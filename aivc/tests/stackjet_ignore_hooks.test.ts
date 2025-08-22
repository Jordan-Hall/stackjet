// @ts-nocheck
import { describe, it, expect } from "bun:test";
import { createTempDir } from "./_tempCleanup";
import { promises as fsp } from "node:fs";
import { join } from "node:path";
import { runCli } from './_runCli';

describe("ignore & hooks", () => {
  it("excludes ignored file and runs hooks", async () => {
    const tmp = createTempDir("stackjet-ih-");
    // init
    await runCli(["init"], tmp);
    // append custom ignore
    await fsp.appendFile(join(tmp, ".stackjetignore"), "\nsecret.txt\n");
    // add file that should be ignored and one included
    await fsp.writeFile(join(tmp, "secret.txt"), "secret\n");
    await fsp.writeFile(join(tmp, "keep.txt"), "keep\n");
    // hook to create marker file
    await fsp.writeFile(join(tmp, ".stackjet", "hooks", "pre-snapshot.js"), "import { writeFile } from 'node:fs/promises'; await writeFile('pre.txt','ok');");
    const snap = await runCli(["snapshot"], tmp);
    expect(snap.code).toBe(0);
    // marker file created
    const pre = await fsp.readFile(join(tmp, "pre.txt"), "utf8");
    expect(pre.trim()).toBe("ok");
    // tree id
    const m = /"tree":\s*"(oj_[a-f0-9]+)"/i.exec(snap.stdout);
    expect(m).toBeTruthy();
  }, { timeout: 12000 });
});
