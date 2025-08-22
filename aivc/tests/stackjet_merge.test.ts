import { describe, it, expect } from "bun:test";
import { promises as fsp } from "node:fs";
import { createTempDir } from "./_tempCleanup";
import { join, dirname } from "node:path";
import { runCli } from './_runCli';

async function writeFile(cwd: string, rel: string, content: string) {
  const p = join(cwd, rel);
  await fsp.mkdir(join(p, ".."), { recursive: true } as any);
  await fsp.writeFile(p, content, "utf8");
}

describe("StackJet merge auto", () => {
  it("merges clean with no conflicts", async () => {
    const tmp = createTempDir("stackjet-test-");
    await runCli(["init"], tmp);
    await writeFile(tmp, "a.txt", "hello\n");
    const snap1 = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    // create initial commit
  const { createCommit } = await import("../src/stackjet/repo");
  const { repoPaths } = await import("../src/stackjet/store");
    const paths = repoPaths(tmp);
    const c1 = await createCommit(paths, snap1, { name: "t" }, "init");
    // branch and commit there
  const { createBranch, switchBranch, createCommit: cc } = await import("../src/stackjet/repo");
    await createBranch(paths, "feature", c1.id);
    await switchBranch(paths, "feature");
    await writeFile(tmp, "b.txt", "world\n");
    const snap2 = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const c2 = await cc(paths, snap2, { name: "t" }, "feat");
    // switch back to main and commit different file
    await switchBranch(paths, "main").catch(()=>{});
    const refs = await (await import("../src/stackjet/store")).readRefs(paths);
    if (!refs.branches?.["main"]) {
      const { writeRefs } = await import("../src/stackjet/store");
      refs.branches = refs.branches ?? {}; refs.branches["main"] = c1.id; refs.currentBranch = "main"; refs.headCommit = c1.id; await writeRefs(paths, refs);
    }
    await writeFile(tmp, "c.txt", "!\n");
    const snap3 = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const c3 = await cc(paths, snap3, { name: "t" }, "main-change");
    // auto merge feature into main should be non-FF with no conflicts
    const res = JSON.parse((await runCli(["merge", "auto", "--target", c2.id], tmp)).stdout);
    expect(res.merged).toBe(true);
    expect(Array.isArray(res.conflicts)).toBe(true);
    expect(res.conflicts.length).toBe(0);
  });

  it("merges with conflict markers for text", async () => {
    const tmp = createTempDir("stackjet-test-");
    await runCli(["init"], tmp);
    await writeFile(tmp, "a.txt", "one\n");
    const snap1 = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
  const { createCommit, createBranch, switchBranch, createCommit: cc } = await import("../src/stackjet/repo");
  const { repoPaths, readRefs, writeRefs } = await import("../src/stackjet/store");
    const paths = repoPaths(tmp);
    const c1 = await createCommit(paths, snap1, { name: "t" }, "init");
    await createBranch(paths, "feature", c1.id);
    await switchBranch(paths, "feature");
    await writeFile(tmp, "a.txt", "one\nfeature\n");
    const snapF = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const cf = await cc(paths, snapF, { name: "t" }, "feat");
    // back to main and conflicting change
  const refs = await readRefs(paths);
  refs.branches = refs.branches ?? {}; refs.branches["main"] = c1.id; refs.currentBranch = "main"; refs.headCommit = c1.id; await writeRefs(paths, refs);
    await writeFile(tmp, "a.txt", "one\nmain\n");
    const snapM = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const cm = await cc(paths, snapM, { name: "t" }, "main-change");
  const res = JSON.parse((await runCli(["merge", "auto", "--target", cf.id], tmp)).stdout);
  // Conflict scenario now returns merged:false with conflicts listed and no commit created
  expect(res.merged).toBe(false);
  expect(Array.isArray(res.conflicts)).toBe(true);
  expect(res.conflicts.length).toBeGreaterThanOrEqual(1);
  expect(res.commit).toBeUndefined();
  });
});
