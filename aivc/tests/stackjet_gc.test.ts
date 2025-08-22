import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

// Basic contract test for `gc` stats command.
// Verifies shape on empty repo then after creating objects.

describe('STACKJET gc stats', () => {
  it('produces stats for empty and populated repo', async () => {
    const tmp = createTempDir('stackjet-test-');
    // init repo
    const init = await runCli(['init'], tmp);
    expect(init.code).toBe(0);

    const emptyStats = await runCli(['gc'], tmp);
    expect(emptyStats.code).toBe(0);
    const es = JSON.parse(emptyStats.stdout);
    expect(es.objects.total).toBeGreaterThanOrEqual(0);
    expect(typeof es.bytes).toBe('number');
    expect(Array.isArray(es.largest)).toBe(true);

    // create file and snapshot twice to create objects
    await fsp.writeFile(join(tmp, 'a.txt'), 'one\n', 'utf8');
    await runCli(['snapshot'], tmp);
    await fsp.writeFile(join(tmp, 'a.txt'), 'one\ntwo\n', 'utf8');
    await runCli(['snapshot'], tmp);
    const populated = await runCli(['gc'], tmp);
    expect(populated.code).toBe(0);
    const ps = JSON.parse(populated.stdout);
    expect(ps.objects.total).toBeGreaterThan(es.objects.total);
    expect(ps.bytes).toBeGreaterThanOrEqual(es.bytes);
    expect(ps.largest.length).toBeLessThanOrEqual(10);
  }, 15000);
});
