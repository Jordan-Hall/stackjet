import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

// Verifies human-readable output of gc (non-JSON) when --human flag used.

describe('STACKJET gc human output', () => {
  it('prints human readable summary', async () => {
    const tmp = createTempDir('stackjet-test-');
    await runCli(['init'], tmp);
    await fsp.writeFile(join(tmp, 'file.txt'), 'line1\n', 'utf8');
    await runCli(['snapshot'], tmp);
    const res = await runCli(['gc', '--human'], tmp);
    expect(res.code).toBe(0);
    // Should not start with '{'
    expect(res.stdout.trim().startsWith('{')).toBe(false);
    expect(res.stdout).toContain('Objects:');
    expect(res.stdout).toContain('Size:');
  }, 15000);
});
