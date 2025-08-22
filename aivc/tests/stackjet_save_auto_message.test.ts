import { describe, it, expect } from 'bun:test';
import { runCli } from './_runCli';
import { createTempDir } from './_tempCleanup';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function hasPrefix(msg: string): boolean {
  return /^(feat|refactor|docs|test|chore)(\(|:)/.test(msg);
}

describe('save auto message', () => {
  it('generates a conventional style auto message when none provided', async () => {
    const dir = createTempDir('stackjet-save-');
    const rInit = await runCli(['init'], dir);
    expect(rInit.code).toBe(0);
    // create src directory + file
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src', 'alpha.ts'), 'export const alpha = 1;');
    const rSave = await runCli(['save', '--json'], dir);
    expect(rSave.code).toBe(0);
    const parsed = JSON.parse(rSave.stdout);
    expect(parsed.unchanged).toBe(false);
    expect(typeof parsed.message).toBe('string');
    expect(hasPrefix(parsed.message)).toBe(true);
  });
});
