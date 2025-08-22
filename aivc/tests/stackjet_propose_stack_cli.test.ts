import { describe, it, expect } from "bun:test";
import { execFile } from "node:child_process";
import { promises as fsp } from "node:fs";
import { join } from "node:path";

import { runCli } from './_runCli';

import { createTempDir } from './_tempCleanup';

describe("STACKJET propose/stack CLI", () => {
  it("lists and shows proposals and stacks, validates merge", async () => {
    const tmp = createTempDir("stackjet-test-");
    await runCli(["init"], tmp);
    // create two snapshots
    await fsp.writeFile(join(tmp, "lib.ts"), "export const a=1;\n", "utf8");
    const base = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    await fsp.writeFile(join(tmp, "app.ts"), "import './lib.ts'; export const b=2;\n", "utf8");
    const head = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const p = JSON.parse((await runCli(["propose", "create", "--title", "Change", "--base", base, "--head", head], tmp)).stdout);
    expect(p.id).toMatch(/^oj_/);
    const list = await runCli(["propose", "list"], tmp);
    expect(list.code).toBe(0);
    const arr = JSON.parse(list.stdout);
    expect(Array.isArray(arr)).toBe(true);
    const show = await runCli(["propose", "show", "--id", p.id], tmp);
    expect(JSON.parse(show.stdout).id).toBe(p.id);
    // stack
    const st = JSON.parse((await runCli(["stack", "create", "--name", "s1", "--items", p.id], tmp)).stdout);
    expect(st.id).toMatch(/^oj_/);
    const sList = await runCli(["stack", "list"], tmp);
    expect(sList.code).toBe(0);
    const sShow = await runCli(["stack", "show", "--id", st.id], tmp);
    expect(JSON.parse(sShow.stdout).id).toBe(st.id);
    const validate = await runCli(["stack", "merge", "--items", p.id], tmp);
    const v = JSON.parse(validate.stdout);
    expect(typeof v.ok).toBe("boolean");
  }, { timeout: 12000 });
});
