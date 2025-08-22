import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { join, resolve } from 'node:path';
import { promises as fsp } from 'node:fs';

// Test that cloning a file:// remote without credentials works (public clone path) and does not prompt for token.

describe('STACKJET clone public file remote', () => {
  it('clones without token and sets head refs', async () => {
    const root = createTempDir('stackjet-clone-public-src-');
    // init source repo
    await runCli(['init'], root);
    // create a file
    await fsp.writeFile(join(root, 'README.txt'), 'hello public clone', 'utf8');
    // snapshot -> commit via ai commit (ensures a commit object exists)
    await runCli(['ai','commit','--question','test','--message','init'], root);
    // create target parent dir
    const parent = createTempDir('stackjet-clone-public-dst-');
    const remoteUrl = 'file://' + root.replace(/\\/g,'/');
    const res = await runCli(['clone', remoteUrl], parent, { CI: '1' });
    expect(res.code).toBe(0);
  const targetDir = join(parent, 'repo');
  // verify .stackjet exists and refs.json has headCommit
  const refsPath = join(targetDir, '.stackjet','meta','refs.json');
  const refsRaw = await fsp.readFile(refsPath,'utf8');
    const refs = JSON.parse(refsRaw);
    expect(refs.headCommit).toBeTruthy();
  });
});
