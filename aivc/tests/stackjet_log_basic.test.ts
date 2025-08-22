import { runCli } from './_runCli';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function createTempDir(prefix: string): string { return mkdtempSync(join(tmpdir(), prefix)); }
function writeFile(dir: string, rel: string, content: string) { const p = join(dir, rel); writeFileSync(p, content, 'utf8'); }

describe('STACKJET log basic', () => {
  it('returns commits in order with limit', async () => {
    const tmp = createTempDir('stackjet-log-');
    await runCli(['init'], tmp);
    await writeFile(tmp, 'a.txt', 'one\n');
    const snap1 = JSON.parse((await runCli(['snapshot'], tmp)).stdout).tree;
    await runCli(['commit', '--tree', snap1, '--message', 'first'], tmp);
    await writeFile(tmp, 'b.txt', 'two\n');
    const snap2 = JSON.parse((await runCli(['snapshot'], tmp)).stdout).tree;
    await runCli(['commit', '--tree', snap2, '--message', 'second'], tmp);
    const res = await runCli(['log', '--json'], tmp);
    expect(res.code).toBe(0);
    const data = JSON.parse(res.stdout);
    expect(data.ok).toBe(true);
    expect(Array.isArray(data.commits)).toBe(true);
    expect(data.commits.length).toBeGreaterThanOrEqual(2);
    // Ensure order: head first; second commit message should be 'second'
    expect(data.commits[0].message).toBe('second');
    // Limit flag
    const res2 = await runCli(['log', '--json', '--limit', '1'], tmp);
    const data2 = JSON.parse(res2.stdout);
    expect(data2.commits.length).toBe(1);
  });
});
