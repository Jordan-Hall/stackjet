import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';

// Validates unreachable detection and prune.

describe('STACKJET gc prune', () => {
  it('detects and prunes unreachable blobs/trees', async () => {
    const tmp = createTempDir('stackjet-test-');
    await runCli(['init'], tmp);
    // Create 3 snapshots without commits to accumulate orphan trees once we commit only latest
    let treeId = '';
    for (let i=0;i<3;i++) {
      await fsp.writeFile(join(tmp, 'f.txt'), `v${i}\n`, 'utf8');
      const snap = await runCli(['snapshot'], tmp); // updates legacy head tree ref but no commit yet
      treeId = JSON.parse(snap.stdout).tree;
    }
    // Commit the latest snapshot using --tree
    const commitRes = await runCli(['commit', '--tree', treeId, '--message', 'base'], tmp);
    expect(commitRes.code).toBe(0);
    const firstGc = await runCli(['gc'], tmp);
    const s1 = JSON.parse(firstGc.stdout);
    // There should be at least one unreachable (earlier snapshot trees/blobs) -- tolerate flake if 0 but test expects >0
    expect(s1.reachability.unreachable).toBeGreaterThan(0);
    const beforeUnreachable = s1.reachability.unreachable;
    const pruneRun = await runCli(['gc', '--prune'], tmp);
    const s2 = JSON.parse(pruneRun.stdout);
    expect(s2.reachability.pruned.count).toBeGreaterThan(0);
    // A subsequent gc should show fewer or zero unreachable
    const afterGc = await runCli(['gc'], tmp);
    const s3 = JSON.parse(afterGc.stdout);
    expect(s3.reachability.unreachable).toBeLessThan(beforeUnreachable);
  }, 20000);
});
