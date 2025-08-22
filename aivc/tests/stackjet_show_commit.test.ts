import { runCli } from './_runCli';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('STACKJET show --commit', () => {
  it('retrieves file from earlier commit', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'stackjet-show-'));
    await runCli(['init'], tmp);
    writeFileSync(join(tmp,'f.txt'),'one\n','utf8');
    const snap1 = JSON.parse((await runCli(['snapshot'], tmp)).stdout).tree;
    const c1 = JSON.parse((await runCli(['commit','--tree',snap1,'--message','first'], tmp)).stdout).id;
    writeFileSync(join(tmp,'f.txt'),'two\n','utf8');
    const snap2 = JSON.parse((await runCli(['snapshot'], tmp)).stdout).tree;
    await runCli(['commit','--tree',snap2,'--message','second'], tmp);
    const show1 = JSON.parse((await runCli(['show','--commit',c1,'--path','f.txt','--json'], tmp)).stdout);
    expect(show1.ok).toBe(true);
    expect(show1.content).toContain('one');
  });
});
