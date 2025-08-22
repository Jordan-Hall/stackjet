import { describe, it, expect } from "bun:test";
import { createTempDir } from "./_tempCleanup";
import { runCli } from './_runCli';
describe("STACKJET MCP", () => {
  it("providers set and run echo", async () => {
    const tmp = createTempDir("stackjet-test-");
    // init
    await runCli(["init"], tmp);
    // providers set
    const providers = [{ id: "builtin", tools: [{ name: "echo" }, { name: "file.read" }] }];
    const pRes = await runCli(["mcp", "providers", "--set", JSON.stringify(providers)], tmp);
    expect(pRes.code).toBe(0);
    // run echo
  const r = await runCli(["mcp", "run", "--provider", "builtin", "--tool", "echo", "--input", JSON.stringify({ a: 1 })], tmp);
    expect(r.code).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.output.a).toBe(1);
    expect(String(out.traceId)).toMatch(/^oj_/);
  });
});
