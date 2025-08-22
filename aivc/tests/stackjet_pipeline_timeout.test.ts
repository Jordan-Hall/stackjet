import { describe, it, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCli as baseRun } from './_runCli';
const runCli = (cwd: string, args: string[], env: Record<string,string> = {}) => baseRun(args, cwd, env).then(r=>({ code: r.code, stdout: r.stdout, stderr: r.stderr }));

describe('pipeline timeout', () => {
  it('enforces timeout placeholder (mock server)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sj-pipe-timeout-'));
    mkdirSync(join(dir, '.stackjet'));
    mkdirSync(join(dir, '.stackjet', 'meta'));
    writeFileSync(join(dir, '.stackjet', 'meta', 'origins.json'), JSON.stringify([{ id: 'hub', url: 'http://localhost:60002' }], null, 2));
    writeFileSync(join(dir, '.stackjet', 'meta', 'config.json'), JSON.stringify({ activeOriginId: 'hub' }, null, 2));

    const http = await import('node:http');
    const pipelines = [{ id: 1, name: 'ci', triggers: ['manual'], config: { steps: [{ name: 'sleep', run: 'node -e "setTimeout(()=>{},2000)"' }] } }];
    const runs: any[] = [];
    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/api/repos/me/app/pipelines') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, pipelines }));
        return;
      }
      if (req.method === 'GET' && req.url === '/api/repos/me/app/pipelines/1/runs') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, runs }));
        return;
      }
      res.statusCode = 404; res.end();
    });
    await new Promise<void>(r => server.listen(60002, () => r()));

    const listRes = await runCli(dir, ['pipeline', 'list', '--repo', 'me/app']);
    expect(listRes.code).toBe(0);
    expect(listRes.stdout).toContain('pipelines');

    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
