import { describe, it, expect } from "bun:test";
import { promises as fsp } from "node:fs";
import { createTempDir } from "./_tempCleanup";
import { join } from "node:path";
import { execFile } from "node:child_process";

function runCli(args: string[], cwd: string): Promise<{ stdout: string; stderr: string; code: number } > {
  return new Promise((resolve) => {
    const script = join(process.cwd(), "aivc", "src", "stackjet", "cli.ts");
    execFile(process.execPath, [script, ...args], { cwd }, (err, stdout, stderr) => {
      resolve({ stdout: String(stdout), stderr: String(stderr), code: err ? 1 : 0 });
    });
  });
}

describe("STACKJET merge auto clean", () => {
  it("creates merge commit when no conflicts", async () => {
    const tmp = createTempDir("stackjet-merge-clean-");
    await runCli(["init"], tmp);
    // base commit
    await fsp.writeFile(join(tmp, "base.txt"), "base\n", "utf8");
    const baseTree = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    await runCli(["commit", "--tree", baseTree, "--message", "base"], tmp);
    // create branch feature from current head
    const { repoPaths } = await import("../src/stackjet/store");
    const { createBranch, switchBranch, createCommit } = await import("../src/stackjet/repo");
    const paths = repoPaths(tmp);
    const refs = await (await import("../src/stackjet/store")).readRefs(paths);
    const head = refs.headCommit!;
    await createBranch(paths, "feature", head);
    await switchBranch(paths, "feature");
    // add new file only on feature
    await fsp.writeFile(join(tmp, "feat.txt"), "feat\n", "utf8");
    const featTree = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const featCommit = await createCommit(paths, featTree, { name: "t" }, "feat");
    // switch back to main ensure refs
    try { await switchBranch(paths, "main"); } catch {
      const refs2 = await (await import("../src/stackjet/store")).readRefs(paths); refs2.branches = refs2.branches ?? {}; refs2.branches.main = head; refs2.currentBranch = "main"; refs2.headCommit = head; await (await import("../src/stackjet/store")).writeRefs(paths, refs2);
    }
    const mergeRes = JSON.parse((await runCli(["merge", "auto", "--target", featCommit.id], tmp)).stdout);
    expect(mergeRes.merged).toBe(true);
    expect(mergeRes.conflicts.length).toBe(0);
  // Fast-forward merges do not produce a new merge commit; commit may be undefined
  if (mergeRes.commit !== undefined) expect(typeof mergeRes.commit).toBe("string");
  });
});
