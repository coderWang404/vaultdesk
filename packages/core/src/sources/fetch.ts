import fs from "node:fs";
import path from "node:path";
import { ensureDir, isDirectory, removePath, sha256, writeJsonAtomic } from "../fsx.js";
import { VaultDeskError } from "../errors.js";
import { git, gitLsRemote, gitWithGitHubFallback } from "../git.js";
import type { SourceRecord } from "../types.js";
import { cacheRoot } from "./select.js";

export interface FetchedSource {
  source: SourceRecord;
  remote: string;
  commit: string;
  root: string;
  cached: boolean;
}

export interface FetchResult {
  commit: string;
  remote: string;
  root: string;
  cached: boolean;
}

export function remoteFor(source: SourceRecord): string {
  if (source.remoteUrl) return source.remoteUrl;
  if (!source.repo) {
    throw new VaultDeskError("source-not-found", `Source ${source.name} has no repo or remote_url`);
  }
  return `https://github.com/${source.repo}.git`;
}

export function cacheBaseFor(source: SourceRecord): string {
  const remote = remoteFor(source);
  const repo = (source.repo ?? "remote").replace(/[^a-zA-Z0-9._-]+/g, "__");
  return path.join(cacheRoot(), "upstream", `${repo}-${sha256(remote).slice(0, 10)}`);
}

async function cloneInto(source: SourceRecord, remote: string, temp: string): Promise<void> {
  const cwd = cacheRoot();
  ensureDir(cwd);
  const attempts = [
    ["clone", "--depth", "1", "--filter=blob:none", "--sparse", "--branch", source.ref, remote, temp],
    ["clone", "--depth", "1", "--sparse", "--branch", source.ref, remote, temp],
    ["clone", "--depth", "1", "--branch", source.ref, remote, temp],
  ];
  let lastError: unknown;
  for (const args of attempts) {
    removePath(temp);
    try {
      await gitWithGitHubFallback(
        ["-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=20", ...args], remote, cwd, {
          timeoutMs: 45_000,
          sshTimeoutMs: 180_000,
          beforeSshFallback: () => removePath(temp),
        },
      );
      return;
    } catch (error) {
      if (error instanceof VaultDeskError && (error.code === "auth-failed" || error.code === "network")) {
        removePath(temp);
        throw error;
      }
      lastError = error;
    }
  }
  throw lastError ?? new VaultDeskError("git-failed", "Could not clone source repository.");
}

export async function fetchUpstream(source: SourceRecord, checkedCommit?: string): Promise<FetchResult> {
  if (source.origin !== "github") {
    throw new VaultDeskError("unsupported", `Source ${source.name} is local and has no upstream`);
  }
  const remote = remoteFor(source);
  const base = cacheBaseFor(source);
  ensureDir(base);
  const commit = checkedCommit ?? await gitLsRemote(remote, source.ref, base);
  // A sparse checkout is only complete for the paths requested by this source.
  // Other sources at the same commit may need different paths.
  const sourcePaths = [
    ...new Set(
      source.skills
        .map((skill) => skill.sourcePath)
        .filter((value): value is string => Boolean(value)),
    ),
  ].sort();
  const fullTree = sourcePaths.length === 0 || sourcePaths.some((value) => value === "." || value === "./");
  const checkoutKey = fullTree ? "full" : sha256(JSON.stringify(sourcePaths)).slice(0, 16);
  const cacheDir = (revision: string) => path.join(base, revision, checkoutKey);
  const cached = (revision: string): boolean => {
    const dir = cacheDir(revision);
    try {
      return isDirectory(path.join(dir, "repo")) &&
        JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")).commit === revision;
    } catch {
      return false;
    }
  };
  if (cached(commit)) {
    return { commit, remote, root: path.join(cacheDir(commit), "repo"), cached: true };
  }

  // Publish the checkout and its metadata together, and key them by the
  // actual revision. The branch can move between ls-remote and clone.
  const temp = fs.mkdtempSync(path.join(base, ".tmp-"));
  const checkout = path.join(temp, "repo");
  try {
    await cloneInto(source, remote, checkout);
    const resolved = (await git(["rev-parse", "HEAD"], checkout, { timeoutMs: 10_000 })).stdout.trim();
    if (checkedCommit && resolved !== checkedCommit) {
      throw new VaultDeskError("conflict", `Upstream moved while checking ${source.name}. Run the check again.`);
    }
    if (fullTree) {
      await git(["sparse-checkout", "disable"], checkout);
    } else {
      const sparse = await git(["sparse-checkout", "set", "--", ...sourcePaths], checkout, { allowFailure: true });
      if (sparse.code !== 0) await git(["sparse-checkout", "disable"], checkout);
    }
    writeJsonAtomic(path.join(temp, "meta.json"), {
      repo: source.repo,
      ref: source.ref,
      commit: resolved,
      source_paths: sourcePaths,
      fetched_at: new Date().toISOString(),
    });
    const destination = cacheDir(resolved);
    ensureDir(path.dirname(destination));
    // Retire an incomplete or mislabelled checkout written by an older app.
    if (isDirectory(destination) && !cached(resolved)) removePath(destination);
    try {
      fs.renameSync(temp, destination);
    } catch (error) {
      if (!cached(resolved)) throw error;
    }
    return { commit: resolved, remote, root: path.join(destination, "repo"), cached: false };
  } finally {
    removePath(temp);
  }
}

export async function fetchAll(sources: SourceRecord[]): Promise<FetchedSource[]> {
  const results: FetchedSource[] = [];
  for (const source of sources) {
    if (source.origin !== "github") continue;
    const fetched = await fetchUpstream(source);
    results.push({ source, ...fetched });
  }
  return results;
}
