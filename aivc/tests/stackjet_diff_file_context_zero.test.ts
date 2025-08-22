// @ts-nocheck
import { runCli } from './_runCli';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function tempDir(prefix: string) { return mkdtempSync(join(tmpdir(), prefix)); }

describe('stackjet diff --context 0 single-file', () => {
  it('returns only changed lines with no surrounding context', async () => {
    const dir = tempDir('stackjet-diff-zero-');
    let r = await runCli(['init'], dir);
    expect(r.code).toBe(0);
    writeFileSync(join(dir,'file.txt'), 'line1\nline2\nline3\nline4\nline5\n');
    r = await runCli(['snapshot','--json'], dir);
    const snap = JSON.parse(r.stdout);
    r = await runCli(['commit','--tree', snap.tree, '--message','baseline'], dir);
    expect(r.code).toBe(0);
    writeFileSync(join(dir,'file.txt'), 'line1\nLINE2\nline3\nline4\nLINE5\n');
    r = await runCli(['status','--json'], dir);
    const status = JSON.parse(r.stdout);
    r = await runCli(['diff','--a', status.baseTree, '--b', status.currentTree, '--path','file.txt','--context','0','--json'], dir);
    expect(r.code).toBe(0);
    const diff = JSON.parse(r.stdout);
    expect(diff.kind).toBe('modify');
    expect(diff.context).toBe(0);
    expect(diff.hunks.length).toBe(2);
    for (const h of diff.hunks) for (const l of h.lines) expect(['+','-']).toContain(l[0]);
  });
});
