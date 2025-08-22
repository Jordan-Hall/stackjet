import { describe, it, expect } from "bun:test";
import { promises as fsp } from "node:fs";
import { createTempDir } from "./_tempCleanup";
import { join } from "node:path";
import { runCli } from './_runCli';

describe("STACKJET diff --from/--to", () => {
  it("produces hunks for modified text file across branches", async () => {
    const tmp = createTempDir("stackjet-diff-branches-");
    await runCli(["init"], tmp);
    // create initial file and commit
    await fsp.writeFile(join(tmp, "f.txt"), "line1\nline2\n", "utf8");
    const snap1 = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const commitMod = await runCli(["commit", "--tree", snap1, "--message", "base"], tmp);
    expect(commitMod.code).toBe(0);
    // create feature branch from current commit
    const { repoPaths, readRefs, writeRefs } = await import("../src/stackjet/store");
    const { createBranch, switchBranch, createCommit } = await import("../src/stackjet/repo");
    const paths = repoPaths(tmp);
    const refs0 = await readRefs(paths);
    const head = refs0.headCommit!;
    await createBranch(paths, "feature", head);
    await switchBranch(paths, "feature");
    // modify file
    await fsp.writeFile(join(tmp, "f.txt"), "line1\nCHANGED\n", "utf8");
    const snap2 = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    await createCommit(paths, snap2, { name: "t" }, "change");
    // switch back to main (create refs if needed)
    try { await switchBranch(paths, "main"); } catch {
      const refs = await readRefs(paths); refs.branches = refs.branches ?? {}; refs.branches.main = head; refs.currentBranch = "main"; refs.headCommit = head; await writeRefs(paths, refs);
    }
    const diff = JSON.parse((await runCli(["diff", "--from", "main", "--to", "feature"], tmp)).stdout);
    expect(Array.isArray(diff.changes)).toBe(true);
  const mod = diff.changes.find((c: any) => c.kind === 'modify' && (c.path === 'f.txt' || c.path === '/f.txt'));
    expect(mod).toBeTruthy();
    expect(Array.isArray(mod.hunks)).toBe(true);
    // ensure hunk shows changed marker lines
    const hunkText = JSON.stringify(mod.hunks);
    expect(hunkText.includes('CHANGED')).toBe(true);
  }, { timeout: 12000 });
});
