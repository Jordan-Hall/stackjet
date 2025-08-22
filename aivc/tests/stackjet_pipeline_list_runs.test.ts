import { describe, it, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCli as baseRun } from './_runCli';
const runCli = (cwd: string, args: string[]) => baseRun(args, cwd).then(r=>({ code: r.code, stdout: r.stdout, stderr: r.stderr }));

describe('pipeline list & runs commands', () => {
  it('lists pipelines and runs (mock API)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sj-pipe-list-'));
    // minimal repo init marker
    mkdirSync(join(dir, '.stackjet'));
    mkdirSync(join(dir, '.stackjet', 'meta'));
    // origins with active origin first
    writeFileSync(join(dir, '.stackjet', 'meta', 'origins.json'), JSON.stringify([{ id: 'hub', url: 'http://localhost:59999' }], null, 2));
    writeFileSync(join(dir, '.stackjet', 'meta', 'config.json'), JSON.stringify({ activeOriginId: 'hub' }, null, 2));

    // mock server
    const http = await import('node:http');
    const pipelines = [{ id: 1, name: 'ci', triggers: ['push'], config: { steps: [{ name: 'echo', run: 'echo hi' }] } }];
    const runs = [{ id: 10, pipeline_id: 1, status: 'success', event: 'push', steps: [] }];
    const server = http.createServer((req, res) => {
      if (req.url === '/api/repos/you/app/pipelines') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, pipelines }));
        return;
      }
      if (req.url === '/api/repos/you/app/pipelines/1/runs') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, runs }));
        return;
      }
      res.statusCode = 404; res.end();
    });
  await new Promise<void>(r => server.listen(59999, () => r()));

    const listRes = await runCli(dir, ['pipeline', 'list', '--repo', 'you/app']);
    // debug output on failure
    if (listRes.code !== 0) {
      console.error('LIST STDOUT', listRes.stdout);
      console.error('LIST STDERR', listRes.stderr);
    }
    expect(listRes.code).toBe(0);
    expect(listRes.stdout).toContain('pipelines');

    const runsRes = await runCli(dir, ['pipeline', 'runs', '--repo', 'you/app', '--id', '1']);
    if (runsRes.code !== 0) {
      console.error('RUNS STDOUT', runsRes.stdout);
      console.error('RUNS STDERR', runsRes.stderr);
    }
    expect(runsRes.code).toBe(0);
    expect(runsRes.stdout).toContain('runs');

    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
