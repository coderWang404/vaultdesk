import path from "node:path";
import { VaultDeskError } from "../errors.js";
import { hashDirectory, isDirectory, isFile, isInside } from "../fsx.js";
import { resolvePluginUpstreamRoot } from "../plugins/upstream.js";
import type { SourceRecord } from "../types.js";

export function resolveUpstreamSkillRoot(
  source: SourceRecord,
  skill: SourceRecord["skills"][number],
  fetchedRoot: string,
): string {
  if (!skill.sourcePath) {
    throw new VaultDeskError("source-not-found", `Skill ${skill.name} has no source_path`);
  }
  const root = path.resolve(fetchedRoot, skill.sourcePath);
  if (!isInside(root, fetchedRoot)) {
    throw new VaultDeskError("path-escape", `source_path escapes the upstream checkout for ${skill.name}`);
  }
  if (!isDirectory(root) || !isFile(path.join(root, "SKILL.md"))) {
    throw new VaultDeskError("upstream-not-found", `Upstream skill not found for ${skill.name}: ${skill.sourcePath}/SKILL.md`, {
      details: { source: source.name, sourcePath: skill.sourcePath },
    });
  }
  return root;
}

/** Compare against the applied content, independently of edits to working copies. */
export function upstreamContentChanged(source: SourceRecord, fetchedRoot: string, commit: string): boolean {
  if (source.shape === "plugin") {
    const root = resolvePluginUpstreamRoot(source, fetchedRoot);
    return source.locked?.hash
      ? hashDirectory(root) !== source.locked.hash
      : source.locked?.commit !== commit;
  }
  // Resolve every path so a removed skill cannot be hidden by an earlier change.
  const skills = source.skills.map((skill) => ({
    root: resolveUpstreamSkillRoot(source, skill, fetchedRoot),
    lockedHash: source.locked?.skills?.[skill.name],
  }));
  return skills.some(({ root, lockedHash }) =>
    lockedHash ? hashDirectory(root) !== lockedHash : source.locked?.commit !== commit,
  );
}
