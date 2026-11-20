import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkSources, openVault, previewUpdate, sourceDiff, updateSources } from "@vaultdesk/core";
import { copyFixture, git, initGitRepo, tempDir } from "./helpers.js";

function commit(dir: string, message: string): void {
  git(dir, ["add", "."]);
  git(dir, ["commit", "-m", message]);
}

function setupStandaloneUpdate(): {
  vaultPath: string;
  vendorFile: string;
  workingFile: string;
  upstreamCommit: string;
  upstream: string;
  upstreamFile: string;
  lockedCommit: string;
} {
  const vaultPath = copyFixture("v2-basic");
  const upstream = tempDir("skill-update-upstream");
  const upstreamSkill = path.join(upstream, "skills", "gh-standalone");
  fs.mkdirSync(upstreamSkill, { recursive: true });
  const workingFile = path.join(vaultPath, "skills", "gh-standalone", "SKILL.md");
  const upstreamFile = path.join(upstreamSkill, "SKILL.md");
  fs.copyFileSync(workingFile, upstreamFile);
  initGitRepo(upstream);
  const lockedCommit = git(upstream, ["rev-parse", "HEAD"]).trim();
  fs.appendFileSync(upstreamFile, "\nUpstream version two.\n");
  commit(upstream, "update skill");
  const upstreamCommit = git(upstream, ["rev-parse", "HEAD"]).trim();

  const sourceFile = path.join(vaultPath, "sources", "gh-standalone.yml");
  fs.writeFileSync(
    sourceFile,
    fs.readFileSync(sourceFile, "utf8").replace("ref: main\n", `ref: main\nremote_url: file://${upstream}\n`),
  );
  const lockPath = path.join(vaultPath, "vault.lock");
  fs.writeFileSync(lockPath, fs.readFileSync(lockPath, "utf8").replace(
    /(^  gh-standalone:\n    commit: ).+$/m, `$1${lockedCommit}`,
  ));
  initGitRepo(vaultPath);
  return {
    vaultPath,
    vendorFile: path.join(vaultPath, "third_party", "gh-standalone", "SKILL.md"),
    workingFile,
    upstreamCommit, upstream, upstreamFile, lockedCommit,
  };
}

describe("skill source update", () => {
  const names = ["gh-standalone"];

  it("discards old commit-only badges and ignores updates outside the registered path", async () => {
    const { vaultPath, upstream, upstreamFile, workingFile, lockedCommit } = setupStandaloneUpdate();
    fs.copyFileSync(workingFile, upstreamFile);
    fs.writeFileSync(path.join(upstream, "README.md"), "Changes outside the registered skill.\n");
    commit(upstream, "move repository head without changing the registered content");
    const remoteCommit = git(upstream, ["rev-parse", "HEAD"]).trim();
    fs.mkdirSync(path.join(vaultPath, ".vault"), { recursive: true });
    fs.writeFileSync(path.join(vaultPath, ".vault", ".gitignore"), "state.json\noperation.json\n");
    fs.writeFileSync(path.join(vaultPath, ".vault", "state.json"), JSON.stringify({
      schema: 1, sources: { "gh-standalone": { status: "update-available", remote_commit: remoteCommit } },
    }));
    const source = async () => (await openVault(vaultPath)).sources.find((entry) => entry.name === names[0]);
    expect((await source())?.status).toBe("unknown");
    const report = await checkSources(vaultPath, { names });
    expect(report.results[0]).toMatchObject({ status: "current", currentCommit: lockedCommit, remoteCommit });
    expect((await source())?.status).toBe("current");
    expect(await sourceDiff(vaultPath, names[0])).toMatchObject({ files: [], upstreamChanged: false });
    expect((await previewUpdate(vaultPath, names)).changes).toEqual([]);
    expect((await updateSources(vaultPath, { names, commit: true })).applied).toBe(false);
    expect((await source())?.locked?.commit).toBe(lockedCommit);

    fs.appendFileSync(workingFile, "\nLocal-only edits.\n");
    commit(vaultPath, "record a local-only edit");
    expect((await sourceDiff(vaultPath, names[0]))).toMatchObject({
      upstreamChanged: false, files: [expect.objectContaining({ path: "SKILL.md" })],
    });
    expect((await previewUpdate(vaultPath, names)).changes).toEqual([]);
    expect((await updateSources(vaultPath, { names })).applied).toBe(false);
    expect(fs.readFileSync(workingFile, "utf8")).toContain("Local-only edits.");
  });

  it("recognizes upstream content already present in the working copy and can pin it", async () => {
    const { vaultPath, upstreamFile, workingFile, vendorFile, upstreamCommit } = setupStandaloneUpdate();
    fs.copyFileSync(upstreamFile, workingFile);
    commit(vaultPath, "working copy already contains the upstream change");
    expect((await checkSources(vaultPath, { names })).results[0]?.status).toBe("update-available");
    const preview = await previewUpdate(vaultPath, names);
    expect(preview.changes).toMatchObject([{ commit: upstreamCommit, diff: { upstreamChanged: true, files: [] } }]);
    expect((await updateSources(vaultPath, { names })).applied).toBe(true);
    expect(fs.readFileSync(vendorFile, "utf8")).toContain("Upstream version two.");
  });

  it("rejects an unreviewed revision and preserves local files when upstream removes SKILL.md only", async () => {
    const { vaultPath, upstream, upstreamFile, workingFile, upstreamCommit } = setupStandaloneUpdate();
    const before = fs.readFileSync(workingFile, "utf8");
    fs.appendFileSync(upstreamFile, "\nUpstream version three.\n");
    commit(upstream, "advance after preview");
    await expect(updateSources(vaultPath, { names, expectedCommits: { [names[0]]: upstreamCommit } }))
      .rejects.toMatchObject({ code: "conflict" });
    fs.rmSync(upstreamFile);
    fs.writeFileSync(path.join(path.dirname(upstreamFile), "README.md"), "The skill was removed.");
    commit(upstream, "remove only the skill entrypoint");
    expect((await checkSources(vaultPath, { names })).results[0]).toMatchObject({ status: "error", errorCode: "upstream-not-found" });
    await expect(updateSources(vaultPath, { names })).rejects.toMatchObject({ code: "upstream-not-found" });
    expect(fs.readFileSync(workingFile, "utf8")).toBe(before);
  });

  it("skips paused sources in bulk previews and updates but permits an explicit manual update", async () => {
    const { vaultPath, workingFile, upstreamCommit } = setupStandaloneUpdate();
    for (const name of ["gh-standalone", "gh-pack"]) {
      const file = path.join(vaultPath, "sources", `${name}.yml`);
      fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("update_mode: review-before-apply", "update_mode: frozen"));
    }
    commit(vaultPath, "pause remote sources");
    const before = fs.readFileSync(workingFile, "utf8");
    const head = git(vaultPath, ["rev-parse", "HEAD"]).trim();
    expect((await previewUpdate(vaultPath)).changes).toEqual([]);
    expect((await updateSources(vaultPath, { commit: true })).changes).toEqual([]);
    expect(git(vaultPath, ["rev-parse", "HEAD"]).trim()).toBe(head);
    expect(fs.readFileSync(workingFile, "utf8")).toBe(before);

    expect((await previewUpdate(vaultPath, ["gh-standalone"])).changes.map((change) => change.name)).toEqual(["gh-standalone"]);
    expect((await updateSources(vaultPath, { names: ["gh-standalone"], commit: true })).applied).toBe(true);
    const source = (await openVault(vaultPath)).sources.find((entry) => entry.name === "gh-standalone");
    expect(source?.locked?.commit).toBe(upstreamCommit);
    expect(source?.updateMode).toBe("frozen");
    expect(fs.readFileSync(workingFile, "utf8")).toContain("Upstream version two.");
  });

  it("blocks a committed pristine vendor edit unless forced", async () => {
    const { vaultPath, vendorFile, workingFile, upstreamCommit } = setupStandaloneUpdate();
    const workingBefore = fs.readFileSync(workingFile, "utf8");
    fs.appendFileSync(vendorFile, "\nCommitted vendor customization.\n");
    commit(vaultPath, "chore: edit pristine vendor");
    expect(git(vaultPath, ["status", "--porcelain"]).trim()).toBe("");
    expect((await openVault(vaultPath)).issues.filter((issue) => issue.severity === "error")).toEqual([]);

    await expect(updateSources(vaultPath, { names: ["gh-standalone"] })).rejects.toMatchObject({
      code: "conflict",
    });
    expect(fs.readFileSync(vendorFile, "utf8")).toContain("Committed vendor customization.");
    expect(fs.readFileSync(workingFile, "utf8")).toBe(workingBefore);

    const forced = await updateSources(vaultPath, { names: ["gh-standalone"], force: true });
    expect(forced.applied).toBe(true);
    expect(fs.readFileSync(vendorFile, "utf8")).toContain("Upstream version two.");
    expect(fs.readFileSync(vendorFile, "utf8")).not.toContain("Committed vendor customization.");
    expect(fs.readFileSync(workingFile, "utf8")).toContain("Upstream version two.");
    expect((await openVault(vaultPath)).sources.find((source) => source.name === "gh-standalone")?.locked?.commit).toBe(upstreamCommit);
  });

  it("blocks a committed deletion of the pristine vendor copy", async () => {
    const { vaultPath, vendorFile, workingFile } = setupStandaloneUpdate();
    const workingBefore = fs.readFileSync(workingFile, "utf8");
    fs.rmSync(path.dirname(vendorFile), { recursive: true, force: true });
    commit(vaultPath, "chore: remove pristine vendor");
    expect(git(vaultPath, ["status", "--porcelain"]).trim()).toBe("");

    await expect(updateSources(vaultPath, { names: ["gh-standalone"] })).rejects.toMatchObject({
      code: "conflict",
    });
    expect(fs.existsSync(vendorFile)).toBe(false);
    expect(fs.readFileSync(workingFile, "utf8")).toBe(workingBefore);
  });
});
