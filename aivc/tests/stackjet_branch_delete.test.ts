import { describe, it, expect } from "bun:test";
import { promises as fsp } from "node:fs";
import { join } from "node:path";
import { runCli } from './_runCli';

import { createTempDir } from './_tempCleanup';

describe("STACKJET branch delete protections", () => {
  it("prevents deleting current and primary branches", async () => {
    const tmp = createTempDir("stackjet-branch-delete-");
    await runCli(["init"], tmp);
    // create a commit so headCommit exists
    await fsp.writeFile(join(tmp, "a.txt"), "hi\n", "utf8");
    const snap = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    await runCli(["commit", "--tree", snap, "--message", "init"], tmp);
    // attempt delete primary (master/main) should fail (depending on which is set)
    const delMain = await runCli(["branch", "delete", "--name", "main"], tmp);
    const delMaster = await runCli(["branch", "delete", "--name", "master"], tmp);
    expect(delMain.code === 0 && delMaster.code === 0).toBe(false);
    // create feature branch and switch, then try deleting it while current should fail
    const { repoPaths } = await import("../src/stackjet/store");
    const { createBranch, switchBranch } = await import("../src/stackjet/repo");
    const paths = repoPaths(tmp);
    const refs = await (await import("../src/stackjet/store")).readRefs(paths);
    const base = refs.headCommit!;
    await createBranch(paths, "feat", base);
    await switchBranch(paths, "feat");
    const delCurrent = await runCli(["branch", "delete", "--name", "feat"], tmp);
    expect(delCurrent.code).toBe(1);
  }, { timeout: 12000 });
});
