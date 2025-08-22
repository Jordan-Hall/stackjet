import { describe, it, expect } from "bun:test";
import { createTempDir } from "./_tempCleanup";
import { execFile } from "node:child_process";
import { promises as fsp } from "node:fs";
import { join } from "node:path";

import { runCli } from './_runCli';

describe("STACKJET MCP repo tools", () => {
  it("diff and context work", async () => {
  const tmp = createTempDir("stackjet-test-");
    await runCli(["init"], tmp);
    // set providers to include repo tools
    const providers = [{ id: "builtin", tools: [{ name: "echo" }, { name: "file.read" }, { name: "repo.diff" }, { name: "repo.context" }] }];
    await runCli(["mcp", "providers", "--set", JSON.stringify(providers)], tmp);
    // Create two snapshots
    await fsp.writeFile(join(tmp, "f.txt"), "a\n", "utf8");
    const a = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    await fsp.writeFile(join(tmp, "f.txt"), "a\nb\n", "utf8");
    const b = JSON.parse((await runCli(["snapshot"], tmp)).stdout).tree;
    const diff = await runCli(["mcp", "run", "--provider", "builtin", "--tool", "repo.diff", "--input", JSON.stringify({ a, b })], tmp);
    expect(diff.code).toBe(0);
    const d = JSON.parse(diff.stdout);
    expect(Array.isArray(d.output.changes)).toBe(true);
    const ctx = await runCli(["mcp", "run", "--provider", "builtin", "--tool", "repo.context", "--input", JSON.stringify({})], tmp);
    expect(ctx.code).toBe(0);
    const c = JSON.parse(ctx.stdout);
    expect(Array.isArray(c.output.files)).toBe(true);
  }, 15000);
});
