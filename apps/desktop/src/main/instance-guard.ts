import fs from "node:fs";
import path from "node:path";

export const CANONICAL_MAC_APP_EXECUTABLE = "/Applications/VaultDesk.app/Contents/MacOS/VaultDesk";

function normalizePath(target: string): string {
  const resolved = path.resolve(target);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

function isInsideDir(child: string, parent: string): boolean {
  const normalizedChild = normalizePath(child);
  const normalizedParent = normalizePath(parent);
  return normalizedChild === normalizedParent || normalizedChild.startsWith(normalizedParent + path.sep);
}

/** Strip launch-specific flags that must not be forwarded to a freshly launched GUI window. */
export function guiForwardArgs(argv: string[]): string[] {
  return argv.slice(1).filter((arg) => arg !== "--vaultdesk-background-worker" && !arg.startsWith("-psn_"));
}

/**
 * Redirect macOS launches from backups, Trash, or unpacked build directories to
 * the installed /Applications/VaultDesk.app bundle when present.
 */
export function shouldRedirectToInstalledApp(input: {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  isBackgroundWorker: boolean;
  customUserData?: string;
  currentExecPath: string;
  userDataDir: string;
  homeDir: string;
  installedExists: boolean;
  canonicalExecPath?: string;
}): boolean {
  if (
    input.platform !== "darwin" ||
    !input.isPackaged ||
    input.isBackgroundWorker ||
    input.customUserData ||
    !input.installedExists
  ) {
    return false;
  }
  const canonical = normalizePath(input.canonicalExecPath ?? CANONICAL_MAC_APP_EXECUTABLE);
  const current = normalizePath(input.currentExecPath);
  if (current === canonical) return false;
  if (isInsideDir(current, input.userDataDir)) return true;
  if (isInsideDir(current, path.join(input.homeDir, ".Trash"))) return true;
  return /\/release\/mac(?:-[a-z0-9]+)?\/VaultDesk\.app\/Contents\/MacOS\/VaultDesk$/i.test(
    current.split(path.sep).join("/"),
  );
}

/**
 * Hand off single-instance ownership if an older or non-canonical instance is
 * currently holding the lock while /Applications/VaultDesk.app launches.
 */
export function shouldRelaunchToCanonicalInstance(input: {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  isBackgroundWorker: boolean;
  customUserData?: string;
  currentExecPath: string;
  currentVersion: string;
  incoming?: unknown;
  canonicalExecPath?: string;
}): string | undefined {
  if (input.platform !== "darwin" || !input.isPackaged || input.isBackgroundWorker || input.customUserData) {
    return undefined;
  }
  if (!input.incoming || typeof input.incoming !== "object") return undefined;
  const candidate = input.incoming as { execPath?: unknown; version?: unknown };
  if (typeof candidate.execPath !== "string" || candidate.execPath.length === 0) return undefined;

  const canonical = normalizePath(input.canonicalExecPath ?? CANONICAL_MAC_APP_EXECUTABLE);
  if (normalizePath(candidate.execPath) !== canonical) return undefined;

  const current = normalizePath(input.currentExecPath);
  if (
    current !== canonical ||
    (typeof candidate.version === "string" && candidate.version.length > 0 && candidate.version !== input.currentVersion)
  ) {
    return input.canonicalExecPath ?? CANONICAL_MAC_APP_EXECUTABLE;
  }
  return undefined;
}
