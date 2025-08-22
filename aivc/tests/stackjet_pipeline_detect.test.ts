import { describe, it, expect } from "bun:test";
import { promises as fsp } from "node:fs";
import { createTempDir } from "./_tempCleanup";
import { join } from "node:path";
import { runCli } from './_runCli';

describe("STACKJET pipeline detect", () => {
  it("suggests steps based on project files", async () => {
    const tmp = createTempDir("stackjet-pipeline-detect-");
    await runCli(["init"], tmp);
    const pkg = { name: "demo", version: "0.0.0", scripts: { test: "bun test", lint: "bunx biome check ." } };
    await fsp.writeFile(join(tmp, "package.json"), JSON.stringify(pkg), "utf8");
    await fsp.writeFile(join(tmp, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022" } }), "utf8");
    const res = await runCli(["pipeline", "detect"], tmp);
    expect(res.code).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.ok).toBe(true);
    const names = out.suggested.map((s:any)=>s.name);
    expect(names).toContain("tests");
    expect(names).toContain("lint");
    expect(names).toContain("typecheck");
  });
});
