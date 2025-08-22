import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

import { runCli } from './_runCli';

describe('STACKJET AI review', () => {
  it('summarizes an empty repo', async () => {
    const tmp = createTempDir('stackjet-test-');
    await runCli(['init'], tmp);
    const r = await runCli(['ai','review'], tmp);
    expect(r.code).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.added).toBe(0);
  });
  it('summarizes simple change', async () => {
    const tmp = createTempDir('stackjet-test-');
    await runCli(['init'], tmp);
    await fs.writeFile(join(tmp,'hello.ts'), 'export function hi(){return 1}\n');
    await runCli(['snapshot'], tmp); // sets head
    await fs.writeFile(join(tmp,'hello.ts'), 'export function hi(){return 2}\nexport function bye(){}\n');
    const r = await runCli(['ai','review'], tmp);
    const j = JSON.parse(r.stdout);
    expect(j.modified + j.added + j.removed).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(j.impactedSymbols)).toBe(true);
  });
});
