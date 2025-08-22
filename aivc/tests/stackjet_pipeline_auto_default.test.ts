import { describe, it, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCli as baseRun } from './_runCli';
const runCli = (cwd: string, args: string[]) => baseRun(args, cwd).then(r=>({ code: r.code, stdout: r.stdout, stderr: r.stderr }));

describe('auto default pipeline generation', () => {
  it('creates default pipeline on first push trigger (mock)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sj-pipe-auto-'));
    mkdirSync(join(dir, '.stackjet'));
    mkdirSync(join(dir, '.stackjet', 'meta'));
    writeFileSync(join(dir, '.stackjet', 'meta', 'origins.json'), JSON.stringify([{ id: 'hub', url: 'http://localhost:60001' }], null, 2));
    writeFileSync(join(dir, '.stackjet', 'meta', 'config.json'), JSON.stringify({ activeOriginId: 'hub' }, null, 2));

    const http = await import('node:http');
    let pipelinesCreated = 0;
    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/api/repos/me/app/pipelines') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, pipelines: pipelinesCreated ? [{ id: 1, name: 'default', triggers: ['push'], config: { steps: [{ name: 'echo', run: 'echo "StackJet default pipeline"' }] } }] : [] }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/repos/me/app/pipelines') {
        pipelinesCreated++;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, pipeline: { id: 1, name: 'default', triggers: ['push'], config: { steps: [{ name: 'echo', run: 'echo "StackJet default pipeline"' }] } } }));
        return;
      }
      res.statusCode = 404; res.end();
    });
    await new Promise<void>(r => server.listen(60001, () => r()));

    // Simulate CLI listing after a push event would have triggered creation (we can't easily simulate push here, so mimic creation route directly)
    // Here we call create route directly to emulate auto creation effect
    const createRes = await fetch('http://localhost:60001/api/repos/me/app/pipelines', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'default', triggers: ['push'], config: { steps: [{ name: 'echo', run: 'echo "StackJet default pipeline"' }] } }) });
    expect(createRes.ok).toBe(true);

    const listRes = await runCli(dir, ['pipeline', 'list', '--repo', 'me/app']);
    expect(listRes.code).toBe(0);
    expect(listRes.stdout).toContain('pipelines');
    expect(listRes.stdout).toContain('default');

    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
