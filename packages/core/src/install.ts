import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { canonicalPath, copyDirectory, copyTree, exists, expandHome, hashDirectory, isDirectory, isInside, nowIso, timestampSlug, movePath, listDirectory, removePath } from "./fsx.js";
import { VaultDeskError } from "./errors.js";
import type { VaultFile } from "@vaultdesk/schema";
import type { InstalledSkill, InstallPlan, InstallResult, InstallSlotPlan, SkillRecord, TargetRecord, VaultSnapshot } from "./types.js";
import { loadVault } from "./vault/model.js";
import { openVault } from "./vault/validate.js";
import { buildSnapshot } from "./build.js";
import { readVaultFile, writeVaultFile } from "./vault/config.js";
import { withWriteLock } from "./vault/lockfile.js";
import { Journal } from "./journal.js";
import { recordTargetInstalled, writeState, readState } from "./vault/state.js";
import { forgetManagedTargetLinks, managedAgentsSkillsRoot, managedSkillLink } from "./distribution.js";
import { presetById } from "./presets.js";

const MARKER = ".vault-managed";

interface InstallSelection {
  names: string[];
  skillsOnly?: boolean;
  dest?: string;
  id?: string;
  preset?: string;
  backupRoot?: string;
}

export interface InstallOptions extends InstallSelection {
  dryRun?: boolean;
  register?: boolean;
  retention?: number;
  rebuild?: boolean;
  alreadyLocked?: boolean;
}

export interface BackupEntry {
  targetId: string;
  timestamp: string;
  path: string;
  skills: string[];
}

export function defaultBackupBase(): string {
  return process.env.VAULTDESK_BACKUP_DIR || path.join(expandHome("~/Library/Application Support/VaultDesk"), "backups");
}

export function backupRootFor(targetId: string, base?: string): string {
  const safe = targetId.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
  const digest = createHash("sha256").update(targetId).digest("hex").slice(0, 12);
  return path.join(base || defaultBackupBase(), `${safe}-${digest}`);
}

function legacyBackupRootFor(targetId: string, base?: string): string | undefined {
  const safe = targetId.replace(/[^a-zA-Z0-9._-]+/g, "_");
  if (safe === "." || safe === "..") return undefined;
  return path.join(base || defaultBackupBase(), safe);
}

function resolveSkills(snapshot: VaultSnapshot, names: string[], skillsOnly = false): SkillRecord[] {
  const selected = new Map<string, SkillRecord>();
  for (const name of names) {
    const source = skillsOnly ? undefined : snapshot.sources.find((entry) => entry.name === name);
    if (source) {
      if (source.shape === "plugin") {
        throw new VaultDeskError(
          "plugin-not-installable",
          `Plugin ${name} is installed by the agent, not VaultDesk.`,
        );
      }
      for (const skill of source.skills) selected.set(skill.name, skill);
      continue;
    }
    const skill = snapshot.skills.find((entry) => entry.name === name);
    if (skill) {
      selected.set(skill.name, skill);
      continue;
    }
    if (snapshot.plugins.some((plugin) => plugin.skills.some((entry) => entry.name === name))) {
      throw new VaultDeskError(
        "plugin-not-installable",
        `Skill ${name} belongs to a plugin; install the plugin with the agent instead.`,
      );
    }
    throw new VaultDeskError("unknown-source", `Unknown source or skill: ${name}`);
  }
  if (selected.size === 0) {
    throw new VaultDeskError("unknown-source", `No skills resolved from: ${names.join(", ")}`);
  }
  return [...selected.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function slotState(slotPath: string, vaultPath: string, targetId: string): { state: InstallSlotPlan["state"]; linkTarget?: string } {
  if (!exists(slotPath) && !isSymlink(slotPath)) return { state: "create" };
  if (isSymlink(slotPath)) {
    if (fs.existsSync(path.join(slotPath, MARKER)) && !managedSkillLink(vaultPath, targetId, path.basename(slotPath), slotPath)) {
      throw new VaultDeskError("conflict", `Refusing to replace a symlink to a managed skill without ownership of the link: ${slotPath}`);
    }
    return { state: "symlink", linkTarget: fs.readlinkSync(slotPath) };
  }
  if (fs.statSync(slotPath).isDirectory() && fs.existsSync(path.join(slotPath, MARKER))) {
    try {
      const marker = JSON.parse(fs.readFileSync(path.join(slotPath, MARKER), "utf8")) as { vault?: string; target_id?: string; skill?: string };
      if (typeof marker.vault === "string" && canonicalPath(marker.vault) === canonicalPath(vaultPath)) {
        const isMaster = path.dirname(slotPath) === managedAgentsSkillsRoot() &&
          marker.target_id === "agents-master" && marker.skill === path.basename(slotPath);
        if (typeof marker.target_id === "string" && marker.target_id !== targetId && !isMaster) {
          throw new VaultDeskError("conflict", `Install slot ${slotPath} belongs to another target: ${marker.target_id}`);
        }
        return { state: "managed" };
      }
    } catch (error) {
      if (error instanceof VaultDeskError) throw error;
      // A malformed marker is not proof of ownership.
    }
    throw new VaultDeskError("conflict", `Refusing to replace a slot managed by another vault: ${slotPath}`);
  }
  return { state: "unmanaged" };
}

function isSymlink(target: string): boolean {
  try {
    return fs.lstatSync(target).isSymbolicLink();
  } catch {
    return false;
  }
}

/** A managed slot whose files no longer match its marker holds content the Vault does not have. */
function managedSlotModified(slotPath: string): boolean {
  try {
    const marker = JSON.parse(fs.readFileSync(path.join(slotPath, MARKER), "utf8")) as { hash?: unknown };
    return typeof marker.hash !== "string" || hashDirectory(slotPath) !== marker.hash;
  } catch {
    return true;
  }
}

const MODIFIED_SUFFIX = "-modified";

/** Keep only the newest saved copy of a locally modified skill: drop older ones once a new one exists. */
function pruneOlderModifiedBackups(backupRoot: string, keepStamp: string, skills: string[]): void {
  for (const entry of listDirectory(backupRoot)) {
    if (!entry.isDirectory() || entry.name === keepStamp || !entry.name.endsWith(MODIFIED_SUFFIX)) continue;
    const stampDir = path.join(backupRoot, entry.name);
    for (const skill of skills) removePath(path.join(stampDir, skill));
    if (listDirectory(stampDir).length === 0) removePath(stampDir);
  }
}

function preservedMasterTargets(slotPath: string, vaultPath: string, skillName: string): Array<{ id: string; path: string; mode: "symlink" | "copy" }> | undefined {
  if (path.dirname(slotPath) !== managedAgentsSkillsRoot() || !fs.existsSync(path.join(slotPath, MARKER))) return undefined;
  const marker = JSON.parse(fs.readFileSync(path.join(slotPath, MARKER), "utf8")) as {
    vault?: string; skill?: string; targets?: unknown;
  };
  if (!marker.vault || canonicalPath(marker.vault) !== vaultPath || marker.skill !== skillName) return undefined;
  if (marker.targets === undefined) return undefined;
  if (!Array.isArray(marker.targets) || !marker.targets.every((target) =>
    target && typeof target === "object" && typeof target.id === "string" &&
    typeof target.path === "string" && (target.mode === "symlink" || target.mode === "copy"))) {
    throw new VaultDeskError("conflict", "Master target links are malformed: " + slotPath);
  }
  return marker.targets;
}

function validateDest(vaultPath: string, dest: string): string {
  if (!dest.startsWith("/") && dest !== "~" && !dest.startsWith("~/")) {
    throw new VaultDeskError("invalid-input", `Install destination must be absolute or start with ~/: ${dest}`);
  }
  const expanded = canonicalPath(expandHome(dest));
  if (!path.isAbsolute(expanded)) {
    throw new VaultDeskError("invalid-input", `Install destination is not absolute: ${dest}`);
  }
  if (isInside(expanded, vaultPath)) {
    throw new VaultDeskError("path-escape", `Refusing to install inside the vault: ${dest}`);
  }
  return expanded;
}

function resolveInstallTarget(snapshot: VaultSnapshot, input: InstallSelection): { dest: string; targetId: string; configuredDest: string } {
  if (!input.preset) {
    if (!input.dest) throw new VaultDeskError("invalid-input", "Install requires a destination or preset.");
    return {
      dest: validateDest(snapshot.path, input.dest),
      targetId: input.id || `target:${input.names.join("+")}`,
      configuredDest: input.dest,
    };
  }
  if (input.dest || input.id) {
    throw new VaultDeskError("invalid-input", "Use a preset or specify a destination and target ID separately.");
  }
  const preset = presetById(input.preset);
  if (!preset) throw new VaultDeskError("invalid-input", `Unknown preset: ${input.preset}`);
  const dest = validateDest(snapshot.path, preset.dest);
  const matches = snapshot.targets.filter((target) => target.expandedDest === dest);
  if (matches.length > 1) {
    throw new VaultDeskError("conflict", `Multiple targets already point at ${dest}: ${matches.map((target) => target.id).join(", ")}. Select an existing target by ID.`);
  }
  return { dest, targetId: matches[0]?.id ?? preset.id, configuredDest: matches[0]?.dest ?? preset.dest };
}

export function planInstall(
  snapshot: VaultSnapshot,
  input: InstallSelection,
): InstallPlan {
  return planInstallAtTarget(snapshot, input, resolveInstallTarget(snapshot, input));
}

function planInstallAtTarget(
  snapshot: VaultSnapshot,
  input: InstallSelection,
  { dest, targetId }: ReturnType<typeof resolveInstallTarget>,
): InstallPlan {
  const vaultPath = snapshot.path;
  const existingTarget = snapshot.targets.find((target) => target.id === targetId);
  if (existingTarget && canonicalPath(expandHome(existingTarget.dest)) !== dest) {
    throw new VaultDeskError("conflict", `Target ${targetId} already points at ${existingTarget.dest}`);
  }
  const backupRoot = backupRootFor(targetId, input.backupRoot);
  const skills = resolveSkills(snapshot, input.names, input.skillsOnly);
  const stamp = timestampSlug();
  const slots: InstallSlotPlan[] = [];
  const warnings: string[] = [];

  for (const skill of skills) {
    const slot = path.join(dest, skill.name);
    const current = slotState(slot, vaultPath, targetId);
    if (current.state === "managed") {
      if (managedSlotModified(slot)) {
        slots.push({
          skill: skill.name,
          slot,
          state: "managed",
          action: "backup-and-replace",
          backupPath: path.join(backupRoot, stamp + MODIFIED_SUFFIX, skill.name),
        });
      } else {
        slots.push({ skill: skill.name, slot, state: "managed", action: "replace-managed" });
      }
    } else if (current.state === "symlink") {
      slots.push({
        skill: skill.name,
        slot,
        state: "symlink",
        action: "replace-symlink",
        linkTarget: current.linkTarget,
      });
    } else if (current.state === "unmanaged") {
      slots.push({
        skill: skill.name,
        slot,
        state: "unmanaged",
        action: "backup-and-replace",
        backupPath: path.join(backupRoot, stamp, skill.name),
      });
    } else {
      slots.push({ skill: skill.name, slot, state: "create", action: "create" });
    }
  }

  if (slots.some((slot) => slot.state === "unmanaged")) {
    warnings.push("Existing unmanaged directories will be moved to the backup root before install.");
  }
  if (slots.some((slot) => slot.state === "managed" && slot.action === "backup-and-replace")) {
    warnings.push("Locally modified managed copies will be moved to the backup root before they are replaced; only the newest backup of each skill is kept.");
  }

  return { targetId, dest, slots, warnings };
}

function planPrune(backupRoot: string, retention: number): void {
  const dirs = listDirectory(backupRoot)
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const excess = dirs.length - retention;
  for (let index = 0; index < excess; index += 1) {
    const name = dirs[index];
    if (name) removePath(path.join(backupRoot, name));
  }
}

function ensureRegistered(snapshot: VaultSnapshot, targetId: string, dest: string, names: string[], skillsOnly = false): void {
  const file = readVaultFile(snapshot.path);
  const existing = file.targets.find((target) => target.id === targetId);
  if (existing) {
    if (canonicalPath(expandHome(existing.dest)) !== canonicalPath(expandHome(dest))) {
      throw new VaultDeskError("conflict", `Target ${targetId} already points at ${existing.dest}`);
    }
    if (skillsOnly || existing.skills_only) {
      // Expand previous source selectors once before fixing the target to exact
      // skill names; adding an exact skill must not drop earlier registrations.
      const previousSkills = snapshot.targets.find((target) => target.id === targetId)?.skills ?? [];
      const addedSkills = resolveSkills(snapshot, names, skillsOnly).map((skill) => skill.name);
      existing.names = [...new Set([...previousSkills, ...addedSkills])];
      existing.skills_only = true;
    } else {
      existing.names = [...new Set([...existing.names, ...names])];
    }
  } else {
    file.targets.push({
      id: targetId,
      dest,
      names: skillsOnly ? resolveSkills(snapshot, names, true).map((skill) => skill.name) : [...names],
      ...(skillsOnly ? { skills_only: true } : {}),
      install_after_update: true,
    });
  }
  writeVaultFile(snapshot.path, file);
}

export async function installSkills(inputPath: string, options: InstallOptions): Promise<InstallResult> {
  const vaultPath = canonicalPath(inputPath);
  const snapshot = await openVault(vaultPath);
  if (snapshot.format !== "v2") {
    throw new VaultDeskError("not-writable-v1", "Install requires a v2 vault. Migrate this vault first.");
  }
  if (snapshot.issues.some((issue) => issue.severity === "error")) {
    throw new VaultDeskError("validation-failed", "Fix validation errors before installing.", {
      details: snapshot.issues.filter((issue) => issue.severity === "error"),
    });
  }
  const plan = planInstall(snapshot, options);
  if (options.dryRun) {
    return {
      targetId: plan.targetId,
      dest: plan.dest,
      installed: 0,
      plan,
      backups: [],
      verification: {
        targetId: plan.targetId,
        filesInPlace: false,
        checked: 0,
        missing: [],
        modified: [],
      },
    };
  }

  const run = async (): Promise<InstallResult> => {
    const journal = Journal.begin(vaultPath, "install", [
      { id: "build", label: "Build skills" },
      { id: "install", label: "Copy skills into destination" },
      { id: "register", label: "Register install target" },
      { id: "verify", label: "Verify installed files" },
    ]);
    try {
      const fresh = await openVault(vaultPath);
      const target = resolveInstallTarget(fresh, options);
      const freshPlan = planInstallAtTarget(fresh, options, target);
      let buildHashes: Record<string, string>;
      if (options.rebuild === false) {
        buildHashes = {};
        for (const skill of resolveSkills(fresh, options.names, options.skillsOnly)) {
          buildHashes[skill.name] = hashDirectory(path.join(vaultPath, "build", "skills", skill.name));
        }
      } else {
        journal.start("build");
        const build = buildSnapshot(fresh);
        buildHashes = build.hashes;
        journal.done("build", `${build.skills.length} skills`);
      }

      journal.start("install");
      fs.mkdirSync(freshPlan.dest, { recursive: true });
      const backups: InstallResult["backups"] = [];
      let installed = 0;
      for (const slot of freshPlan.slots) {
        const artifact = path.join(vaultPath, "build", "skills", slot.skill);
        if (!fs.existsSync(path.join(artifact, "SKILL.md"))) {
          throw new VaultDeskError("source-not-found", `Built artifact missing for ${slot.skill}`);
        }
        const preservedTargets = slot.state === "managed"
          ? preservedMasterTargets(slot.slot, vaultPath, slot.skill)
          : undefined;
        switch (slot.action) {
          case "replace-symlink":
            fs.unlinkSync(slot.slot);
            break;
          case "replace-managed":
            removePath(slot.slot);
            break;
          case "backup-and-replace": {
            if (!slot.backupPath) throw new VaultDeskError("operation-failed", "Backup path missing");
            removePath(slot.backupPath);
            movePath(slot.slot, slot.backupPath);
            backups.push({ skill: slot.skill, from: slot.slot, to: slot.backupPath });
            break;
          }
          case "create":
            break;
        }
        copyTree(artifact, slot.slot);
        const installedAt = nowIso();
        const hash = buildHashes[slot.skill] ?? hashDirectory(slot.slot);
        fs.writeFileSync(
          path.join(slot.slot, MARKER),
          JSON.stringify({ vault: vaultPath, target_id: freshPlan.targetId, skill: slot.skill, installed_at: installedAt, hash, ...(preservedTargets ? { targets: preservedTargets } : {}) }, null, 2) + "\n",
          "utf8",
        );
        installed += 1;
      }
      journal.done("install", `${installed} skills`);

      if (options.register !== false) {
        journal.start("register");
        ensureRegistered(fresh, freshPlan.targetId, target.configuredDest, options.names, options.skillsOnly);
        journal.done("register", freshPlan.targetId);
      } else {
        journal.skipped("register");
      }

      const retention = options.retention ?? 10;
      if (backups.length > 0) {
        const root = backupRootFor(freshPlan.targetId, options.backupRoot);
        const modified = backups.filter((backup) => path.basename(path.dirname(backup.to)).endsWith(MODIFIED_SUFFIX));
        if (modified.length > 0) {
          pruneOlderModifiedBackups(root, path.basename(path.dirname(modified[0]!.to)), modified.map((backup) => backup.skill));
        }
        planPrune(root, retention);
      }

      const targetHash = `sha256:${createHash("sha256")
        .update(
          freshPlan.slots.map((slot) => [slot.skill, buildHashes[slot.skill] ?? hashDirectory(path.join(vaultPath, "build", "skills", slot.skill))] as const)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, hash]) => `${name}:${hash}`)
            .join("|"),
        )
        .digest("hex")}`;
      recordTargetInstalled(
        vaultPath,
        freshPlan.targetId,
        targetHash,
        backups[0]?.to ? path.dirname(path.dirname(backups[0].to)) : undefined,
      );

      journal.start("verify");
      const verification = verifyTargetRecord(await loadVault(vaultPath), freshPlan.targetId);
      journal.done("verify", verification.filesInPlace ? "files in place" : "verification found differences");
      journal.finish();

      return {
        targetId: freshPlan.targetId,
        dest: freshPlan.dest,
        installed,
        plan: freshPlan,
        backups,
        verification,
      };
    } catch (error) {
      journal.fail("failed", (error as Error).message);
      throw error;
    }
  };
  return options.alreadyLocked ? run() : withWriteLock(vaultPath, run);
}

export function verifyTargetRecord(snapshot: VaultSnapshot, targetId: string): InstallResult["verification"] {
  const target = snapshot.targets.find((entry) => entry.id === targetId);
  if (!target) {
    throw new VaultDeskError("unknown-target", `Unknown install target: ${targetId}`);
  }
  const missing: string[] = [];
  const modified: string[] = [];
  let checked = 0;

  for (const skillName of target.skills) {
    const slot = path.join(target.expandedDest, skillName);
    checked += 1;
    if (!exists(slot) && !isSymlink(slot)) {
      missing.push(skillName);
      continue;
    }
    if (isSymlink(slot)) {
      if (!managedSkillLink(snapshot.path, targetId, skillName, slot)?.contentMatches) modified.push(skillName);
      continue;
    }
    const markerPath = path.join(slot, MARKER);
    if (!fs.existsSync(markerPath)) {
      modified.push(skillName);
      continue;
    }
    try {
      const marker = JSON.parse(fs.readFileSync(markerPath, "utf8")) as { vault?: string; target_id?: string; skill?: string; hash?: string };
      const sameVault = marker.vault ? canonicalPath(marker.vault) === canonicalPath(snapshot.path) : false;
      const sharedMaster = canonicalPath(target.expandedDest) === managedAgentsSkillsRoot() &&
        marker.target_id === "agents-master" && marker.skill === skillName;
      if (!sameVault || (marker.target_id && marker.target_id !== targetId && !sharedMaster) || (marker.skill && marker.skill !== skillName)) {
        modified.push(skillName);
        continue;
      }
      if (marker.hash && hashDirectory(slot) !== marker.hash) {
        modified.push(skillName);
      }
    } catch {
      modified.push(skillName);
    }
  }

  return {
    targetId,
    filesInPlace: missing.length === 0 && modified.length === 0,
    checked,
    missing,
    modified,
  };
}

export async function verifyTarget(inputPath: string, targetId: string): Promise<InstallResult["verification"]> {
  const snapshot = await loadVault(inputPath);
  return verifyTargetRecord(snapshot, targetId);
}

export async function removeTarget(
  inputPath: string,
  targetId: string,
  options: { deleteFiles?: boolean; backupRoot?: string; retention?: number } = {},
): Promise<{ removed: string; backupPath?: string; filesMoved: string[] }> {
  const vaultPath = canonicalPath(inputPath);
  const snapshot = await openVault(vaultPath);
  if (snapshot.format !== "v2") throw new VaultDeskError("not-writable-v1", "Migrate this vault first.");
  const target = snapshot.targets.find((entry) => entry.id === targetId);
  if (!target) throw new VaultDeskError("unknown-target", `Unknown install target: ${targetId}`);

  return withWriteLock(vaultPath, async () => {
    const journal = Journal.begin(vaultPath, "remove", [
      { id: "files", label: "Move managed files to backup" },
      { id: "unregister", label: "Remove target registration" },
    ]);
    const filesMoved: string[] = [];
    let backupPath: string | undefined;
    try {
      if (options.deleteFiles) {
        journal.start("files");
        const stamp = timestampSlug();
        for (const skillName of target.skills) {
          if (canonicalPath(target.expandedDest) === managedAgentsSkillsRoot()) continue;
          const slot = path.join(target.expandedDest, skillName);
          if (!fs.existsSync(slot) && !isSymlink(slot)) continue;
          if (managedSkillLink(vaultPath, targetId, skillName, slot)) {
            fs.unlinkSync(slot);
            continue;
          }
          const markerPath = path.join(slot, MARKER);
          if (!fs.existsSync(markerPath)) continue;
          let marker: { vault?: string; target_id?: string; skill?: string };
          try {
            marker = JSON.parse(fs.readFileSync(markerPath, "utf8")) as { vault?: string; target_id?: string; skill?: string };
          } catch {
            continue;
          }
          if (!marker.vault || canonicalPath(marker.vault) !== vaultPath) continue;
          if (marker.target_id && marker.target_id !== targetId) continue;
          if (marker.skill && marker.skill !== skillName) continue;
          if (!marker.target_id && snapshot.targets.some(
            (other) => other.id !== targetId && canonicalPath(other.expandedDest) === canonicalPath(target.expandedDest) && other.skills.includes(skillName),
          )) continue;
          const destination = path.join(
            backupRootFor(targetId, options.backupRoot),
            `${stamp}-removed`,
            skillName,
          );
          movePath(slot, destination);
          filesMoved.push(destination);
        }
        backupPath = filesMoved[0] ? path.dirname(filesMoved[0]) : undefined;
        journal.done("files", `${filesMoved.length} moved`);
      } else {
        for (const skillName of target.skills) {
          const slot = path.join(target.expandedDest, skillName);
          const linked = managedSkillLink(vaultPath, targetId, skillName, slot);
          if (!linked) continue;
          const stage = slot + ".vaultdesk-detached-" + randomUUID().slice(0, 8);
          copyDirectory(linked.master, stage);
          const oldLink = fs.readlinkSync(slot);
          try {
            fs.unlinkSync(slot);
            fs.renameSync(stage, slot);
          } catch (error) {
            fs.rmSync(stage, { recursive: true, force: true });
            if (!exists(slot) && !isSymlink(slot)) fs.symlinkSync(oldLink, slot);
            throw error;
          }
        }
        journal.skipped("files");
      }

      forgetManagedTargetLinks(vaultPath, targetId, target.dest, target.skills);
      journal.start("unregister");
      const file = readVaultFile(vaultPath);
      file.targets = file.targets.filter((entry) => entry.id !== targetId);
      writeVaultFile(vaultPath, file);
      const state = readState(vaultPath);
      delete state.targets[targetId];
      writeState(vaultPath, state);
      journal.done("unregister");
      journal.finish();
      if (options.retention) planPrune(backupRootFor(targetId, options.backupRoot), options.retention);
      return { removed: targetId, backupPath, filesMoved };
    } catch (error) {
      journal.fail("failed", (error as Error).message);
      throw error;
    }
  });
}

export async function restoreBackup(
  inputPath: string,
  options: { targetId: string; backupPath: string; name: string; backupRoot?: string; retention?: number },
): Promise<{ restored: string; previousBackup?: string }> {
  const vaultPath = canonicalPath(inputPath);
  const snapshot = await openVault(vaultPath);
  if (snapshot.format !== "v2") throw new VaultDeskError("not-writable-v1", "Migrate this vault first.");
  const target = snapshot.targets.find((entry) => entry.id === options.targetId);
  if (!target) throw new VaultDeskError("unknown-target", `Unknown install target: ${options.targetId}`);
  if (!target.skills.includes(options.name)) {
    throw new VaultDeskError("invalid-input", `Skill ${options.name} does not belong to target ${options.targetId}`);
  }
  const source = canonicalPath(options.backupPath);
  const backupRoot = canonicalPath(backupRootFor(options.targetId, options.backupRoot));
  const legacyRoot = legacyBackupRootFor(options.targetId, options.backupRoot);
  const legacyCollision = snapshot.targets.some(
    (other) => other.id !== options.targetId && legacyBackupRootFor(other.id, options.backupRoot) === legacyRoot,
  );
  const sourceRoot = path.dirname(path.dirname(source));
  const fromCurrentRoot = sourceRoot === backupRoot;
  const fromUnambiguousLegacyRoot = legacyRoot && !legacyCollision && sourceRoot === canonicalPath(legacyRoot);
  if (path.basename(source) !== options.name || (!fromCurrentRoot && !fromUnambiguousLegacyRoot)) {
    throw new VaultDeskError("invalid-input", `Backup path is not a ${options.name} snapshot for target ${options.targetId}`);
  }
  if (!isDirectory(source)) throw new VaultDeskError("source-not-found", `Backup path does not exist: ${options.backupPath}`);

  return withWriteLock(vaultPath, async () => {
    const slot = path.join(target.expandedDest, options.name);
    let previousBackup: string | undefined;
    if (exists(slot) || isSymlink(slot)) {
      if (isSymlink(slot)) {
        fs.unlinkSync(slot);
      } else if (fs.existsSync(path.join(slot, MARKER))) {
        slotState(slot, vaultPath, options.targetId);
        previousBackup = path.join(
          backupRootFor(options.targetId, options.backupRoot),
          `${timestampSlug()}-replaced`,
          options.name,
        );
        movePath(slot, previousBackup);
      } else {
        throw new VaultDeskError("conflict", `Refusing to overwrite an unmanaged directory: ${slot}`);
      }
    }
    fs.mkdirSync(path.dirname(slot), { recursive: true });
    copyTree(source, slot);
    fs.writeFileSync(
      path.join(slot, MARKER),
      JSON.stringify(
        { vault: vaultPath, target_id: options.targetId, skill: options.name, installed_at: nowIso(), hash: hashDirectory(slot) },
        null,
        2,
      ) + "\n",
      "utf8",
    );
    if (options.retention) planPrune(backupRootFor(options.targetId, options.backupRoot), options.retention);
    return { restored: options.name, previousBackup };
  });
}

export async function listBackups(targetId?: string, base?: string): Promise<BackupEntry[]> {
  const roots = targetId
    ? [backupRootFor(targetId, base), legacyBackupRootFor(targetId, base)].filter((root): root is string => Boolean(root))
    : listDirectory(base || defaultBackupBase()).filter((entry) => entry.isDirectory()).map((entry) => path.join(base || defaultBackupBase(), entry.name));
  const result: BackupEntry[] = [];
  for (const root of roots) {
    for (const stamp of listDirectory(root).filter((entry) => entry.isDirectory())) {
      const dir = path.join(root, stamp.name);
      const skills = listDirectory(dir)
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
      result.push({ targetId: targetId ?? path.basename(root), timestamp: stamp.name, path: dir, skills });
    }
  }
  return result.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function reinstallTargets(
  inputPath: string,
  names?: string[],
  options: { rebuild?: boolean; backupRoot?: string; retention?: number; alreadyLocked?: boolean } = {},
): Promise<InstallResult[]> {
  const vaultPath = canonicalPath(inputPath);
  const snapshot = await openVault(vaultPath);
  if (snapshot.format !== "v2") throw new VaultDeskError("not-writable-v1", "Migrate this vault first.");
  const selected = names && names.length > 0 ? new Set(names) : null;

  const matches = snapshot.targets.filter((target) => {
    if (!target.installAfterUpdate) return false;
    if (!selected) return true;
    const resolved = new Set([...target.names, ...target.skills]);
    for (const name of selected) {
      if (resolved.has(name)) return true;
      const source = snapshot.sources.find((entry) => entry.name === name);
      if (source?.skills.some((skill) => target.skills.includes(skill.name))) return true;
    }
    return false;
  });

  const results: InstallResult[] = [];
  for (const target of matches) {
    results.push(
      await installSkills(vaultPath, {
        names: target.names,
        skillsOnly: target.skillsOnly,
        dest: target.dest,
        id: target.id,
        register: false,
        rebuild: options.rebuild,
        backupRoot: options.backupRoot,
        retention: options.retention,
        alreadyLocked: options.alreadyLocked,
      }),
    );
  }
  return results;
}

export function installedSlots(snapshot: VaultSnapshot): InstalledSkill[] {
  return snapshot.targets.flatMap((target) => target.installed);
}

export function targetOf(snapshot: VaultSnapshot, id: string): TargetRecord | undefined {
  return snapshot.targets.find((target) => target.id === id);
}

export function vaultFileOf(vaultPath: string): VaultFile {
  return readVaultFile(vaultPath);
}
