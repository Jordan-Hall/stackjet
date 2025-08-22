import { describe, it, expect } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { runCli } from './_runCli';

function hasGit(): boolean { try { execFileSync('git', ['--version']); return true; } catch { return false; } }

describe('STACKJET git migrate', () => {
  if (!hasGit()) {
    it('skipped - git not available', () => { expect(true).toBe(true); });
    return;
  }
  it('imports a small git repo history', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sj-gitmig-'));
    execFileSync('git', ['init'], { cwd: dir });
    writeFileSync(join(dir, 'a.txt'), 'one');
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['-c','user.name=Test','-c','user.email=test@example.com','commit','-m','first'], { cwd: dir });
    writeFileSync(join(dir, 'a.txt'), 'one-two');
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['-c','user.name=Test','-c','user.email=test@example.com','commit','-m','second'], { cwd: dir });
    const rInit = await runCli(['init'], dir); expect(rInit.code).toBe(0);
    const rMig = await runCli(['git','migrate','--json'], dir); expect(rMig.code).toBe(0);
    const mig = JSON.parse(rMig.stdout); expect(mig.ok).toBe(true); expect(mig.migrated).toBe(2);
    const rStatus = await runCli(['status','--json'], dir); expect(rStatus.code).toBe(0);
    const status = JSON.parse(rStatus.stdout); expect(status.counts.total).toBe(0);
  });
});
