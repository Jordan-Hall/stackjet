import { describe, it, expect } from "bun:test";
import { promises as fsp } from "node:fs";
import { createTempDir } from "./_tempCleanup";
import { join } from "node:path";
import { createServer } from "node:http";

import { runCli } from './_runCli';

describe("STACKJET pipeline create", () => {
  it("POSTs pipeline definition to hub", async () => {
    const tmp = createTempDir("stackjet-pipeline-create-");
    // minimal repo init to satisfy origin detection
    await runCli(["init"], tmp);
    // Fake origins file with hub pointing to local server
  const originsDir = join(tmp, ".stackjet", "meta", "origins.json");
    // We'll spin up a small server to capture POST
    let received: any = null;
    const server = await new Promise<{ port: number; close: ()=>void }>(resolve => {
      const srv = createServer((req, res) => {
        if (!req.url) { res.statusCode = 404; res.end('no url'); return; }
        if (req.method === 'POST' && req.url.includes('/api/repos/myorg/myrepo/pipelines')) {
          let body = '';
            req.on('data', d => body += d);
            req.on('end', () => {
              try { received = JSON.parse(body); } catch { received = null; }
              const resp = JSON.stringify({ ok: true, pipeline: { id: 1, name: received?.name || 'ci' } });
              res.setHeader('content-type','application/json');
              res.end(resp);
            });
            return;
        }
        if (req.method === 'GET' && req.url.endsWith('/api/auth/me')) {
          const resp = JSON.stringify({ user: { username: 'tester' } });
          res.setHeader('content-type','application/json');
          res.end(resp); return;
        }
        res.statusCode = 404; res.end('not found');
      }).listen(0, () => {
        const addr = srv.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve({ port, close: ()=>srv.close() });
      });
    });
    const base = `http://localhost:${server.port}`;
    // Write origins config manually
  await fsp.mkdir(join(tmp, '.stackjet', 'meta'), { recursive: true });
    await fsp.writeFile(originsDir, JSON.stringify([{ id: 'stackjet', url: base }]), 'utf8');
    // Provide credentials file so login not required for create
  await fsp.writeFile(join(tmp, '.stackjet', 'meta', 'credentials.json'), JSON.stringify([{ originId: 'stackjet', token: 'fake', user: 'tester' }]), 'utf8');
  await fsp.writeFile(join(tmp, '.stackjet', 'meta', 'config.json'), JSON.stringify({ activeOriginId: 'stackjet' }), 'utf8');
    const steps = JSON.stringify([{ name: 'tests', run: 'bun test' }]);
    const res = await runCli(["pipeline", "create", "--repo", "myorg/myrepo", "--name", "ci", "--steps", steps, "--triggers", "pull_request,manual"], tmp);
  server.close();
    if (res.code !== 0) {
      console.error('pipeline create stdout:', res.stdout);
      console.error('pipeline create stderr:', res.stderr);
    }
    expect(res.code).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.ok).toBe(true);
    expect(received).not.toBeNull();
    expect(received.name).toBe('ci');
    expect(received.triggers).toEqual(["pull_request", "manual"]);
    expect(Array.isArray(received.config.steps)).toBe(true);
    expect(received.config.steps[0].name).toBe('tests');
  });
});
