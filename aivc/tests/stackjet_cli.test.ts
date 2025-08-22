import { describe, it, expect } from "bun:test";
import { createTempDir } from "./_tempCleanup";
import { runCli } from './_runCli';

describe("STACKJET CLI", () => {
  it("initializes a repo", async () => {
    const tmp = createTempDir("stackjet-test-");
    const r = await runCli(["init"], tmp);
    expect(r.code).toBe(0);
  });
});
