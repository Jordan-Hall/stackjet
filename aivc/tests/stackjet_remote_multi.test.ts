import { describe, it, expect } from "bun:test";
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { runCli } from './_runCli';
import { createTempDir } from './_tempCleanup';

// Test multi-remote push/pull using explicit --origin without switching active origin each time

describe("STACKJET multiple remotes push/pull", () => {
  it("pushes to two different file remotes via --origin and pulls from second", async () => {
    const local = createTempDir("stackjet-multi-local-");
    const remote1 = createTempDir("stackjet-remote1-");
    const remote2 = createTempDir("stackjet-remote2-");
    await runCli(["init"], local);
    // add two origins
    await runCli(["origin","add","--id","o1","--url",`file://${remote1.replaceAll('\\','/')}`], local);
    await runCli(["origin","add","--id","o2","--url",`file://${remote2.replaceAll('\\','/')}`], local);
    // set active to o1 only
    await runCli(["origin","use","--id","o1"], local);
    // login both
    await runCli(["auth","login","--origin","o1","--token","tok1"], local);
    await runCli(["auth","login","--origin","o2","--token","tok2"], local);
    // create commit
    await fsp.writeFile(join(local, 'file.txt'), 'hello multi\n', 'utf8');
    const snap = JSON.parse((await runCli(["snapshot"], local)).stdout).tree;
    await runCli(["commit","--tree", snap, "--message","multi"], local);
    // push explicitly to o2 (not active) using --origin
    const push2 = JSON.parse((await runCli(["remote","push","--origin","o2"], local)).stdout);
    expect(push2.ok).toBe(true);
    // push to active (o1) without flag
    const push1 = JSON.parse((await runCli(["remote","push"], local)).stdout);
    expect(push1.ok).toBe(true);
    // fresh repo pull from o2 using --origin
    const other = createTempDir("stackjet-multi-other-");
    await runCli(["init"], other);
    await runCli(["origin","add","--id","o2","--url",`file://${remote2.replaceAll('\\','/')}`], other);
    await runCli(["auth","login","--origin","o2","--token","tok2"], other);
    const pull2 = JSON.parse((await runCli(["remote","pull","--origin","o2"], other)).stdout);
    expect(pull2.ok).toBe(true);
  }, { timeout: 15000 });
});
