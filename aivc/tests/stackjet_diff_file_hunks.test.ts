import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

// Tests the new single file diff path with hunks

describe('STACKJET diff file hunks', () => {
  it('produces hunks for modified utf8 file', async () => {
    const tmp = createTempDir('stackjet-diff-file-');
    // init repo
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    await fsp.writeFile(join(tmp,'file.txt'), 'line1\nline2\nline3\n', 'utf8');
    const snap = await runCli(['snapshot'], tmp); const snapJson = JSON.parse(snap.stdout); const tree = snapJson.tree;
    const commit = await runCli(['commit','--tree', tree, '--message','base'], tmp); const commitJson = JSON.parse(commit.stdout); expect(commitJson.id).toBeTruthy();
    // modify file
    await fsp.writeFile(join(tmp,'file.txt'), 'line1\nline TWO\nline3\nline4 added\n', 'utf8');
    const snap2 = await runCli(['snapshot'], tmp); const tree2 = JSON.parse(snap2.stdout).tree;
    const diff = await runCli(['diff','--a', tree, '--b', tree2, '--path', 'file.txt','--json'], tmp);
    expect(diff.code).toBe(0);
    const out = JSON.parse(diff.stdout);
    expect(out.kind).toBe('modify');
    expect(out.path).toBe('file.txt');
    expect(Array.isArray(out.hunks)).toBe(true);
    const h = out.hunks[0];
    expect(h.lines.some((l:string)=>l.startsWith('-line2'))).toBe(true);
    expect(h.lines.some((l:string)=>l.startsWith('+line TWO'))).toBe(true);
    expect(h.lines.some((l:string)=>l.startsWith('+line4 added'))).toBe(true);
  }, 15000);

  it('indicates add for new file', async () => {
    const tmp = createTempDir('stackjet-diff-file-');
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    await fsp.writeFile(join(tmp,'base.txt'), 'base\n', 'utf8');
    const snap = await runCli(['snapshot'], tmp); const tree = JSON.parse(snap.stdout).tree;
    const commit = await runCli(['commit','--tree', tree, '--message','base'], tmp); expect(commit.code).toBe(0);
    await fsp.writeFile(join(tmp,'new.txt'), 'hello\nworld\n', 'utf8');
    const snap2 = await runCli(['snapshot'], tmp); const tree2 = JSON.parse(snap2.stdout).tree;
    const diff = await runCli(['diff','--a', tree, '--b', tree2, '--path', 'new.txt','--json'], tmp);
    const out = JSON.parse(diff.stdout);
    expect(out.kind).toBe('add');
    expect(out.hunks[0].lines.some((l:string)=>l.startsWith('+hello'))).toBe(true);
  }, 15000);

  it('indicates delete for removed file', async () => {
    const tmp = createTempDir('stackjet-diff-file-');
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    await fsp.writeFile(join(tmp,'gone.txt'), 'gone\n', 'utf8');
    const snap = await runCli(['snapshot'], tmp); const tree = JSON.parse(snap.stdout).tree;
    const commit = await runCli(['commit','--tree', tree, '--message','base'], tmp); expect(commit.code).toBe(0);
    await fsp.unlink(join(tmp,'gone.txt'));
    const snap2 = await runCli(['snapshot'], tmp); const tree2 = JSON.parse(snap2.stdout).tree;
    const diff = await runCli(['diff','--a', tree, '--b', tree2, '--path', 'gone.txt','--json'], tmp);
    const out = JSON.parse(diff.stdout);
    expect(out.kind).toBe('delete');
    expect(out.hunks[0].lines.some((l:string)=>l.startsWith('-gone'))).toBe(true);
  }, 15000);
});
