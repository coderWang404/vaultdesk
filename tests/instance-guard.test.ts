import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CANONICAL_MAC_APP_EXECUTABLE,
  guiForwardArgs,
  shouldRedirectToInstalledApp,
  shouldRelaunchToCanonicalInstance,
} from "../apps/desktop/src/main/instance-guard.js";

describe("instance-guard", () => {
  it("strips background worker and macOS process serial number flags", () => {
    expect(
      guiForwardArgs([
        "/Applications/VaultDesk.app/Contents/MacOS/VaultDesk",
        "--vaultdesk-background-worker",
        "-psn_0_12345",
        "--vault=/tmp/v",
      ]),
    ).toEqual(["--vault=/tmp/v"]);
  });

  it("redirects packaged macOS GUI runs from Local Builds, Trash, or release/mac* when installed app exists", () => {
    const temp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "vaultdesk-guard-"));
    const canonical = path.join(temp, "Applications", "VaultDesk.app", "Contents", "MacOS", "VaultDesk");
    const userDataDir = path.join(temp, "Library", "Application Support", "VaultDesk");
    const homeDir = temp;
    fs.mkdirSync(path.dirname(canonical), { recursive: true });
    fs.writeFileSync(canonical, "");

    const base = {
      platform: "darwin" as const,
      isPackaged: true,
      isBackgroundWorker: false,
      userDataDir,
      homeDir,
      installedExists: true,
      canonicalExecPath: canonical,
    };

    const localBuild = path.join(userDataDir, "Local Builds", "20261120", "VaultDesk.app", "Contents", "MacOS", "VaultDesk");
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: localBuild })).toBe(true);

    const trashed = path.join(homeDir, ".Trash", "VaultDesk.app", "Contents", "MacOS", "VaultDesk");
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: trashed })).toBe(true);

    const releaseBuild = path.join(temp, "repo", "release", "mac-arm64", "VaultDesk.app", "Contents", "MacOS", "VaultDesk");
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: releaseBuild })).toBe(true);

    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: canonical })).toBe(false);
    expect(
      shouldRedirectToInstalledApp({
        ...base,
        currentExecPath: path.join(homeDir, "Applications", "VaultDesk.app", "Contents", "MacOS", "VaultDesk"),
      }),
    ).toBe(false);
    expect(
      shouldRedirectToInstalledApp({
        ...base,
        currentExecPath: "/Volumes/VaultDesk 1.2.20/VaultDesk.app/Contents/MacOS/VaultDesk",
      }),
    ).toBe(false);
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: localBuild, customUserData: "/tmp/ud" })).toBe(false);
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: localBuild, isBackgroundWorker: true })).toBe(false);
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: localBuild, isPackaged: false })).toBe(false);
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: localBuild, installedExists: false })).toBe(false);
    expect(shouldRedirectToInstalledApp({ ...base, currentExecPath: localBuild, platform: "linux" })).toBe(false);

    fs.rmSync(temp, { recursive: true, force: true });
  });

  it("relaunches non-canonical or stale instances when the canonical installed app triggers second-instance", () => {
    const temp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "vaultdesk-relaunch-"));
    const canonical = path.join(temp, "Applications", "VaultDesk.app", "Contents", "MacOS", "VaultDesk");
    const stale = path.join(temp, "Local Builds", "VaultDesk.app", "Contents", "MacOS", "VaultDesk");

    expect(
      shouldRelaunchToCanonicalInstance({
        platform: "darwin",
        isPackaged: true,
        isBackgroundWorker: false,
        currentExecPath: stale,
        currentVersion: "1.2.19",
        incoming: { execPath: canonical, version: "1.2.20" },
        canonicalExecPath: canonical,
      }),
    ).toBe(canonical);

    expect(
      shouldRelaunchToCanonicalInstance({
        platform: "darwin",
        isPackaged: true,
        isBackgroundWorker: false,
        currentExecPath: canonical,
        currentVersion: "1.2.19",
        incoming: { execPath: canonical, version: "1.2.20" },
        canonicalExecPath: canonical,
      }),
    ).toBe(canonical);

    expect(
      shouldRelaunchToCanonicalInstance({
        platform: "darwin",
        isPackaged: true,
        isBackgroundWorker: false,
        currentExecPath: canonical,
        currentVersion: "1.2.20",
        incoming: { execPath: canonical, version: "1.2.20" },
        canonicalExecPath: canonical,
      }),
    ).toBeUndefined();

    expect(
      shouldRelaunchToCanonicalInstance({
        platform: "darwin",
        isPackaged: true,
        isBackgroundWorker: false,
        customUserData: "/tmp/test-ud",
        currentExecPath: stale,
        currentVersion: "1.2.19",
        incoming: { execPath: canonical, version: "1.2.20" },
        canonicalExecPath: canonical,
      }),
    ).toBeUndefined();

    expect(
      shouldRelaunchToCanonicalInstance({
        platform: "darwin",
        isPackaged: true,
        isBackgroundWorker: false,
        currentExecPath: stale,
        currentVersion: "1.2.19",
        incoming: { execPath: stale, version: "1.2.20" },
        canonicalExecPath: canonical,
      }),
    ).toBeUndefined();

    expect(CANONICAL_MAC_APP_EXECUTABLE).toBe("/Applications/VaultDesk.app/Contents/MacOS/VaultDesk");
    fs.rmSync(temp, { recursive: true, force: true });
  });
});
