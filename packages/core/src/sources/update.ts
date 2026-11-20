import fs from "node:fs";
import path from "node:path";
import {
  canonicalPath,
  copyDirectory,
  copyTree,
  hashDirectory,
  hashText,
  isDirectory,
  relativeSlash,
  removePath,
} from "../fsx.js";
import { VaultDeskError } from "../errors.js";
import { commitPaths, isGitRepo, isWorktreeClean } from "../git.js";
import { openVault, validateVault } from "../vault/validate.js";
import { withWriteLock } from "../vault/lockfile.js";
import { Journal } from "../journal.js";
import { buildVault } from "../build.js";
import { writeLock, recordCheck, recordSourceApplied } from "../vault/state.js";
import { reinstallTargets } from "../install.js";
import type { DiffFile, SourceDiff, UpdateChange, UpdateResult, VaultSnapshot } from "../types.js";
import type { LockFile } from "@vaultdesk/schema";
import { selectSources } from "./select.js";
import { fetchUpstream } from "./fetch.js";
import { diffSourceRecord } from "./diff.js";
import { resolveUpstreamSkillRoot } from "./content.js";
import { inspectPlugin } from "../plugins/discover.js";
import { refreshPluginSourceMetadata } from "../plugins/import.js";
import { resolvePluginUpstreamRoot } from "../plugins/upstream.js";

export interface UpdateOptions {
  names?: string[];
  /** Reject upstream revisions that were not included in the reviewed preview. */
  expectedCommits?: Record<string, string>;
  commit?: boolean;
  install?: boolean;
  force?: boolean;
  commitMessage?: string;
  backupRoot?: string;
  retention?: number;
  /** The caller holds the vault write lock for an outer transaction. */
  alreadyLocked?: boolean;
  /** Automatic transactions preflight only the paths they will change. */
  allowUnrelatedDirty?: boolean;
}

function buildLock(snapshot: VaultSnapshot): LockFile {
  const sources: LockFile["sources"] = {};
  for (const source of snapshot.sources) {
    if (source.origin === "github" && source.locked) sources[source.name] = source.locked;
  }
  return { schema: 1, sources };
}

function modifiedSkills(source: VaultSnapshot["sources"][number], fetchedRoot: string): string[] {
  return source.skills.filter((skill) => {
    const lockedHash = source.locked?.skills?.[skill.name];
    if (skill.contentHash === lockedHash) return false;
    return skill.contentHash !== hashDirectory(resolveUpstreamSkillRoot(source, skill, fetchedRoot));
  }).map((skill) => skill.name);
}

function modifiedVendors(source: VaultSnapshot["sources"][number]): string[] {
  return source.skills
    .filter((skill) => {
      const locked = source.locked?.skills?.[skill.name];
      return !locked || !skill.vendorPath || hashDirectory(skill.vendorPath) !== locked;
    })
    .map((skill) => skill.name);
}

function hasVendorDrift(source: VaultSnapshot["sources"][number]): boolean {
  if (source.shape === "plugin") {
    return !!source.vendorRoot && hashDirectory(source.vendorRoot) !== source.locked?.hash;
  }
  return modifiedVendors(source).length > 0;
}

function copyUpstreamSkill(
  source: VaultSnapshot["sources"][number],
  skill: VaultSnapshot["sources"][number]["skills"][number],
  fetchedRoot: string,
): { vendorWritten: boolean; workingWritten: boolean } {
  const upstream = resolveUpstreamSkillRoot(source, skill, fetchedRoot);
  let vendorWritten = false;
  if (skill.vendorPath) {
    removePath(skill.vendorPath);
    fs.mkdirSync(path.dirname(skill.vendorPath), { recursive: true });
    copyTree(upstream, skill.vendorPath);
    vendorWritten = true;
  }
  removePath(skill.workingPath);
  fs.mkdirSync(path.dirname(skill.workingPath), { recursive: true });
  copyTree(upstream, skill.workingPath);
  return { vendorWritten, workingWritten: true };
}

function copyUpstreamPlugin(
  source: VaultSnapshot["sources"][number],
  upstreamRoot: string,
): void {
  if (source.vendorRoot) {
    removePath(source.vendorRoot);
    fs.mkdirSync(path.dirname(source.vendorRoot), { recursive: true });
    copyDirectory(upstreamRoot, source.vendorRoot);
  }
  removePath(source.workingPath);
  fs.mkdirSync(path.dirname(source.workingPath), { recursive: true });
  copyDirectory(upstreamRoot, source.workingPath);
}

export async function updateSources(inputPath: string, options: UpdateOptions = {}): Promise<UpdateResult> {
  const vaultPath = canonicalPath(inputPath);
  if (!options.alreadyLocked) {
    return withWriteLock(vaultPath, () => updateSources(vaultPath, { ...options, alreadyLocked: true }));
  }
  const snapshot = await openVault(vaultPath);
  if (snapshot.format !== "v2") {
    throw new VaultDeskError("not-writable-v1", "Updates require a v2 vault. Migrate this vault first.");
  }
  if (snapshot.issues.some((issue) => issue.severity === "error")) {
    throw new VaultDeskError("validation-failed", "Fix validation errors before updating.", {
      details: snapshot.issues.filter((issue) => issue.severity === "error"),
    });
  }
  if (!(await isGitRepo(vaultPath))) {
    throw new VaultDeskError("git-failed", "Updates require the vault to be a Git repository.");
  }
  if (!options.allowUnrelatedDirty && !(await isWorktreeClean(vaultPath))) {
    throw new VaultDeskError("git-not-clean", "Commit or stash local changes before updating.");
  }

  const selected = selectUpdateSources(snapshot, options.names);
  const warnings: string[] = [];
  const github = selected.filter((source) => source.origin === "github");
  for (const source of selected) {
    if (source.origin === "local") warnings.push(`${source.name}: local source, nothing to update.`);
  }
  if (github.length === 0) {
    return { applied: false, names: selected.map((source) => source.name), changes: [], warnings };
  }

  const fetched = new Map<string, { root: string; commit: string }>();
  const changes: UpdateChange[] = [];
  for (const source of github) {
    const upstream = await fetchUpstream(source);
    if (options.expectedCommits && options.expectedCommits[source.name] !== upstream.commit) {
      throw new VaultDeskError("conflict", `Upstream changed for ${source.name}. Reopen the update preview to review the new revision.`);
    }
    fetched.set(source.name, { root: upstream.root, commit: upstream.commit });
    const diff = await diffSourceRecord(source, upstream.root, upstream.commit);
    if (diff.upstreamChanged || (options.force && (diff.files.length > 0 || hasVendorDrift(source)))) {
      changes.push({ name: source.name, commit: upstream.commit, files: diff.files });
    }
  }

  if (changes.length === 0) {
    return { applied: false, names: github.map((source) => source.name), changes: [], warnings };
  }

  const blocked: string[] = [];
  const changedNames = new Set(changes.map((change) => change.name));
  for (const source of github) {
    if (!changedNames.has(source.name)) continue;
    if (options.force) continue;
    if (source.shape === "plugin") {
      const pluginRoots = [source.workingPath, source.vendorRoot].filter(
        (root): root is string => typeof root === "string" && isDirectory(root),
      );
      if (!source.locked?.hash && pluginRoots.length > 0) {
        blocked.push(`${source.name}: no plugin lock hash`);
      } else if (
        source.locked?.hash && pluginRoots.some((root) => {
          const hash = hashDirectory(root);
          if (hash === source.locked?.hash) return false;
          return root !== source.workingPath || hash !== hashDirectory(
            resolvePluginUpstreamRoot(source, fetched.get(source.name)!.root),
          );
        })
      ) {
        blocked.push(`${source.name}: plugin root modified since the last apply (copy or revert first)`);
      }
      continue;
    }
    if (!source.locked?.skills && source.skills.some((skill) => isDirectory(skill.workingPath))) {
      blocked.push(`${source.name}: no per-skill lock entry`);
      continue;
    }
    const modified = modifiedSkills(source, fetched.get(source.name)!.root);
    if (modified.length > 0) {
      blocked.push(`${source.name}: ${modified.join(", ")} modified since the last apply (fork or revert first)`);
    }
    const vendorModified = modifiedVendors(source);
    if (vendorModified.length > 0) {
      blocked.push(`${source.name}: pristine vendor copy for ${vendorModified.join(", ")} modified or missing since the last apply (revert first)`);
    }
  }
  if (blocked.length > 0) {
    throw new VaultDeskError("conflict", "Source copies have local changes. Use --force to overwrite.", {
      details: blocked,
    });
  }

  const apply = async (): Promise<UpdateResult> => {
    const journal = Journal.begin(vaultPath, "update", [
      { id: "write", label: "Write vendor and working copies" },
      { id: "lock", label: "Update lock file" },
      { id: "build", label: "Rebuild artifacts" },
      { id: "validate", label: "Validate vault" },
      { id: "install", label: "Reinstall affected targets" },
      { id: "commit", label: "Commit changes" },
    ]);
    let active = "write";
    try {
      const fresh = await openVault(vaultPath);
      const freshChanged = new Set(changes.map((change) => change.name));
      const changedSkills = new Set<string>();
      const changedPlugins = new Set<string>();
      const writePaths = new Set<string>();

      journal.start("write");
      for (const source of fresh.sources) {
        if (!freshChanged.has(source.name)) continue;
        const upstream = fetched.get(source.name);
        if (!upstream) continue;
        if (source.shape === "plugin") {
          const upstreamRoot = resolvePluginUpstreamRoot(source, upstream.root);
          copyUpstreamPlugin(source, upstreamRoot);
          const inspected = inspectPlugin({
            root: source.workingPath,
            vaultPath,
            sourceName: source.name,
            origin: "github",
            repo: source.repo,
            ref: source.ref,
            warnings: [],
          });
          source.locked = {
            commit: upstream.commit,
            hash: hashDirectory(source.workingPath),
            skills: Object.fromEntries(inspected.skills.map((skill) => [skill.name, skill.contentHash])),
          };
          source.status = "current";
          refreshPluginSourceMetadata(vaultPath, source, inspected.manifests);
          changedPlugins.add(source.name);
          if (source.vendorRoot) writePaths.add(relativeSlash(vaultPath, canonicalPath(source.vendorRoot)));
          writePaths.add(relativeSlash(vaultPath, canonicalPath(source.workingPath)));
          if (source.metadataPath) writePaths.add(relativeSlash(vaultPath, canonicalPath(source.metadataPath)));
          continue;
        }
        for (const skill of source.skills) {
          copyUpstreamSkill(source, skill, upstream.root);
          skill.contentHash = hashDirectory(skill.workingPath);
          changedSkills.add(skill.name);
          if (skill.vendorPath) writePaths.add(relativeSlash(vaultPath, canonicalPath(skill.vendorPath)));
          writePaths.add(relativeSlash(vaultPath, canonicalPath(skill.workingPath)));
        }
        source.locked = {
          commit: upstream.commit,
          hash: hashText(
            JSON.stringify(
              source.skills
                .map((skill) => [skill.name, skill.contentHash] as const)
                .sort(([a], [b]) => a.localeCompare(b)),
            ),
          ),
          skills: Object.fromEntries(source.skills.map((skill) => [skill.name, skill.contentHash])),
        };
        source.status = "current";
      }
      journal.done("write", `${changedSkills.size} skills, ${changedPlugins.size} plugins`);

      journal.start("lock");
      writeLock(vaultPath, buildLock(fresh));
      writePaths.add("vault.lock");
      for (const change of changes) recordSourceApplied(vaultPath, change.name);
      recordCheck(vaultPath, {
        checkedAt: new Date().toISOString(),
        results: changes.map((change) => ({
          name: change.name,
          origin: "github",
          status: "current",
          remoteCommit: change.commit,
        })),
        warnings: [],
      });
      journal.done("lock");

      const hasSkillChanges = fresh.sources.some(
        (source) => freshChanged.has(source.name) && source.shape !== "plugin",
      );
      active = "build";
      let buildSkills: string[] = [];
      if (hasSkillChanges) {
        journal.start("build");
        const build = await buildVault(vaultPath);
        buildSkills = build.skills;
        journal.done("build", `${buildSkills.length} skills`);
      } else {
        journal.skipped("build", "plugin-only update");
      }

      active = "validate";
      journal.start("validate");
      const validation = await validateVault(vaultPath);
      if (!validation.ok) {
        throw new VaultDeskError("validation-failed", "Updated vault failed validation.", {
          details: validation.errors,
        });
      }
      journal.done("validate", `${validation.warnings.length} warnings`);

      let install: UpdateResult["install"];
      const installNames = changes
        .map((change) => change.name)
        .filter((name) => fresh.sources.find((source) => source.name === name)?.shape !== "plugin");
      if (options.install && installNames.length > 0) {
        active = "install";
        journal.start("install");
        install = await reinstallTargets(vaultPath, installNames, {
          rebuild: false,
          backupRoot: options.backupRoot,
          retention: options.retention,
          alreadyLocked: true,
        });
        journal.done("install", `${install.length} targets`);
      } else {
        journal.skipped("install", options.install ? "no installable changes" : undefined);
      }

      let commit: string | undefined;
      if (options.commit) {
        active = "commit";
        journal.start("commit");
        const message =
          options.commitMessage?.trim() ||
          `chore: update ${changes.map((change) => change.name).join(", ")}`;
        commit = await commitPaths(vaultPath, [...writePaths], message);
        journal.done("commit", commit);
      } else {
        journal.skipped("commit");
      }

      journal.finish();
      return {
        applied: true,
        names: changes.map((change) => change.name),
        changes,
        validation,
        build: { skills: buildSkills },
        install,
        commit,
        warnings,
      };
    } catch (error) {
      journal.fail(active, (error as Error).message);
      throw error;
    }
  };
  return apply();
}

export async function previewUpdate(
  inputPath: string,
  names?: string[],
): Promise<{ changes: { name: string; commit: string; diff: SourceDiff }[]; warnings: string[] }> {
  const snapshot = await openVault(inputPath);
  const selected = selectUpdateSources(snapshot, names).filter((source) => source.origin === "github");
  const changes: { name: string; commit: string; diff: SourceDiff }[] = [];
  const warnings: string[] = [];
  for (const source of selected) {
    const upstream = await fetchUpstream(source);
    const diff = await diffSourceRecord(source, upstream.root, upstream.commit);
    if (diff.upstreamChanged) {
      changes.push({ name: source.name, commit: upstream.commit, diff });
    }
  }
  return { changes, warnings };
}

/** A named manual update is explicit; bulk updates must preserve paused sources. */
function selectUpdateSources(snapshot: VaultSnapshot, names?: string[]) {
  return selectSources(snapshot, names).filter((source) => names?.length || source.updateMode !== "frozen");
}

export function updateSummary(changes: UpdateChange[]): { files: number; binary: number } {
  const files = changes.flatMap((change) => change.files as DiffFile[]);
  return { files: files.length, binary: files.filter((file) => file.binary).length };
}
