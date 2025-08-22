import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

describe('STACKJET status', () => {
  it('reports adds, modifies, deletes with categories', async () => {
    const tmp = createTempDir('stackjet-status-');
    // init repo
    const init = await runCli(['init'], tmp);
    expect(init.code).toBe(0);

    // baseline files
    await fsp.writeFile(join(tmp, 'README.md'), '# Title\n', 'utf8'); // docs
    await fsp.mkdir(join(tmp, 'src'));
    await fsp.writeFile(join(tmp, 'src', 'app.ts'), 'export const x = 1;\n', 'utf8'); // code
    await fsp.mkdir(join(tmp, 'tests'));
    await fsp.writeFile(join(tmp, 'tests', 'app.test.ts'), 'test("a",()=>{});\n', 'utf8'); // tests

    // snapshot + commit baseline
    const snap = await runCli(['snapshot'], tmp);
    const snapJson = JSON.parse(snap.stdout);
    const snapTree = snapJson.tree;
  const commit = await runCli(['commit','--tree', snapTree, '--message','base'], tmp);
  const commitJson = JSON.parse(commit.stdout);
  expect(commitJson.id).toBeTruthy();

    // Make changes
    await fsp.writeFile(join(tmp, 'README.md'), '# Title\nMore text.\n', 'utf8'); // modify docs
    await fsp.writeFile(join(tmp, 'package.json'), '{"name":"status-test"}\n', 'utf8'); // add config
    await fsp.writeFile(join(tmp, 'src', 'app.ts'), 'export const x = 2;\n', 'utf8'); // modify code
    await fsp.unlink(join(tmp, 'tests', 'app.test.ts')); // delete tests

    const statusRun = await runCli(['status','--json'], tmp);
    expect(statusRun.code).toBe(0);
    const out = JSON.parse(statusRun.stdout);
    expect(out.ok).toBe(true);
    // Expect 4 changes
    expect(out.counts.total).toBe(4);
    expect(out.counts.adds).toBe(1);
    expect(out.counts.modifies).toBe(2);
    expect(out.counts.deletes).toBe(1);
    // Category counts
    expect(out.byCategory.docs.total).toBe(1);
    expect(out.byCategory.config.total).toBe(1);
    expect(out.byCategory.code.total).toBe(1);
    expect(out.byCategory.tests.total).toBe(1);
  }, 15000);
});
