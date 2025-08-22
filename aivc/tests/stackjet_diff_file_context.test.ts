import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

// Tests context-limited hunks (--context) for single-file diff.

describe('STACKJET diff file context hunks', () => {
  it('splits distant changes into separate context hunks', async () => {
    const tmp = createTempDir('stackjet-diff-context-');
    const init = await runCli(['init'], tmp); expect(init.code).toBe(0);
    // base file 10 lines
    const baseLines = Array.from({length:10}, (_,i)=>`line${i+1}`);
    await fsp.writeFile(join(tmp,'file.txt'), baseLines.join('\n') + '\n', 'utf8');
    const snap = await runCli(['snapshot'], tmp); const tree = JSON.parse(snap.stdout).tree;
    const commit = await runCli(['commit','--tree', tree, '--message','base'], tmp); expect(commit.code).toBe(0);
    // modify line2 and line9 far apart, add a new line after line9
    const mod = baseLines.slice();
    mod[1] = 'line2 MOD';
    mod[8] = 'line9 MOD';
    mod.splice(9,0,'line9_5 NEW');
    await fsp.writeFile(join(tmp,'file.txt'), mod.join('\n') + '\n', 'utf8');
    const snap2 = await runCli(['snapshot'], tmp); const tree2 = JSON.parse(snap2.stdout).tree;
    const diff = await runCli(['diff','--a', tree, '--b', tree2, '--path', 'file.txt', '--context', '1', '--json'], tmp);
    expect(diff.code).toBe(0);
    const out = JSON.parse(diff.stdout);
    expect(out.kind).toBe('modify');
    expect(Array.isArray(out.hunks)).toBe(true);
    // Expect more than 1 hunk due to distance and context=1
    expect(out.hunks.length).toBeGreaterThan(1);
    // Each hunk should have at most (changed lines + 2 context lines)
    for (const h of out.hunks) {
      expect(h.lines.length).toBeLessThanOrEqual(6); // loose bound
    }
  }, 20000);
});
