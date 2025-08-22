import { describe, it, expect } from 'bun:test';
import { createTempDir } from './_tempCleanup';
import { runCli } from './_runCli';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

describe('embeddings command', () => {
  it('builds and searches embeddings', async () => {
    const dir = createTempDir('stackjet-emb-');
    const rInit = await runCli(['init'], dir);
    expect(rInit.code).toBe(0);
    mkdirSync(join(dir,'src'), { recursive: true });
    writeFileSync(join(dir,'src','a.ts'), 'export function alpha() { return 1 }');
    writeFileSync(join(dir,'src','b.ts'), 'export const beta = () => 2;');
    const build = await runCli(['embeddings','build','--dim','16','--json'], dir);
    expect(build.code).toBe(0);
    const bj = JSON.parse(build.stdout);
    expect(bj.ok).toBe(true);
    expect(typeof bj.id).toBe('string');
    const search = await runCli(['embeddings','search','--query','alpha','--k','3','--json'], dir);
    expect(search.code).toBe(0);
    const sj = JSON.parse(search.stdout);
    expect(sj.ok).toBe(true);
    expect(Array.isArray(sj.results)).toBe(true);
    expect(sj.results.length).toBeGreaterThan(0);
  });
});
