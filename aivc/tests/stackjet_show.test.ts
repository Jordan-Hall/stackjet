import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

// Basic tests for show command

describe('STACKJET show', () => {
  it('shows current working file content (mode=current default)', async () => {
    const tmp = createTempDir('stackjet-show-');
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    await fsp.writeFile(join(tmp,'hello.txt'), 'hi there\n', 'utf8');
    const res = await runCli(['show','--path','hello.txt','--json'], tmp);
    expect(res.code).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.ok).toBe(true);
    expect(out.content).toBe('hi there\n');
    expect(out.mode).toBe('current');
  }, 10000);

  it('shows base (committed) content with --mode base', async () => {
    const tmp = createTempDir('stackjet-show-');
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    await fsp.writeFile(join(tmp,'file.txt'), 'base\n', 'utf8');
    const snap = await runCli(['snapshot'], tmp);
    const snapJson = JSON.parse(snap.stdout); const tree = snapJson.tree;
    const commit = await runCli(['commit','--tree', tree, '--message','base'], tmp);
    const commitJson = JSON.parse(commit.stdout); expect(commitJson.id).toBeTruthy();
    // modify working copy
    await fsp.writeFile(join(tmp,'file.txt'), 'base modified\n', 'utf8');
    // show base
    const baseRes = await runCli(['show','--path','file.txt','--mode','base','--json'], tmp);
    const baseOut = JSON.parse(baseRes.stdout);
    expect(baseOut.ok).toBe(true);
    expect(baseOut.content).toBe('base\n');
    // show current
    const curRes = await runCli(['show','--path','file.txt','--mode','current','--json'], tmp);
    const curOut = JSON.parse(curRes.stdout);
    expect(curOut.ok).toBe(true);
    expect(curOut.content).toBe('base modified\n');
  }, 15000);

  it('errors on missing file', async () => {
    const tmp = createTempDir('stackjet-show-');
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    const res = await runCli(['show','--path','missing.txt','--json'], tmp);
    const out = JSON.parse(res.stdout);
    expect(out.error).toBeTruthy();
  }, 10000);
});
