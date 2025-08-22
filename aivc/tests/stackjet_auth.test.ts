import { describe, it, expect } from "bun:test";
import { createTempDir } from "./_tempCleanup";
import { execFile } from "node:child_process";
import { promises as fsp } from "node:fs";
import { join } from "node:path";

import { runCli } from './_runCli';

describe("STACKJET auth/origin", () => {
  it("adds origin, logs in, whoami shows masked token", async () => {
    const tmp = createTempDir("stackjet-test-");
      await runCli(["init"], tmp);
      const add = await runCli(["origin", "add", "--id", "origin1", "--url", "https://stackjet.example"], tmp);
    expect(add.code).toBe(0);
      const listOut = await runCli(["origin", "list"], tmp);
  const list = JSON.parse(listOut.stdout);
    expect(Array.isArray(list)).toBe(true);
      const use = await runCli(["origin", "use", "--id", "origin1"], tmp);
    expect(use.code).toBe(0);
      const login = await runCli(["auth", "login", "--origin", "origin1", "--user", "alice", "--token", "tok_1234567890abcdef"], tmp);
    expect(login.code).toBe(0);
      const whoOut = await runCli(["auth", "whoami"], tmp);
  const who = JSON.parse(whoOut.stdout);
    expect(who.activeOrigin?.id).toBe("origin1");
    expect(who.user).toBe("alice");
    expect(typeof who.token).toBe("string");
    expect(who.token.startsWith("tok_")).toBe(true);
    expect(who.token.endsWith("cdef")).toBe(true);
    }, { timeout: 10000 });
});
