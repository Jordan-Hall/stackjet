import { describe, it, expect } from "bun:test";
import { execFile } from "node:child_process";
import { promises as fsp } from "node:fs";

import { join } from 'node:path';
import { runCli } from './_runCli';

import { createTempDir } from './_tempCleanup';

describe("STACKJET remote push/pull (file://)", () => {
  it("pushes to file remote and pulls into a fresh repo", async () => {
    const local = createTempDir("stackjet-test-local-");
    const remoteDir = createTempDir("stackjet-remote-");
    await runCli(["init"], local);
    // configure origin and login
    await runCli(["origin", "add", "--id", "origin1", "--url", `file://${remoteDir.replaceAll('\\','/')}`], local);
    await runCli(["origin", "use", "--id", "origin1"], local);
    await runCli(["auth", "login", "--origin", "origin1", "--token", "tok_abc"], local);
    // commit something
    await fsp.writeFile(join(local, "a.txt"), "hi\n", "utf8");
    const snap = JSON.parse((await runCli(["snapshot"], local)).stdout).tree;
  await runCli(["commit", "--tree", snap, "--message", "init"], local);
    const push = JSON.parse((await runCli(["remote", "push"], local)).stdout);
    expect(push.ok).toBe(true);
    // fresh repo pulls
  const other = createTempDir("stackjet-test-other-");
    await runCli(["init"], other);
    await runCli(["origin", "add", "--id", "origin1", "--url", `file://${remoteDir.replaceAll('\\','/')}`], other);
    await runCli(["origin", "use", "--id", "origin1"], other);
    await runCli(["auth", "login", "--origin", "origin1", "--token", "tok_abc"], other);
    const pull = JSON.parse((await runCli(["remote", "pull"], other)).stdout);
    expect(pull.ok).toBe(true);
    // check refs head exists
    const { readRefs, repoPaths: rp } = await import("../src/stackjet/store");
    const refs = await readRefs(rp(other));
    expect(!!refs.headCommit).toBe(true);
  }, { timeout: 12000 });
});
