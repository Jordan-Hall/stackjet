import { describe, it, expect } from 'bun:test';
import { promises as fsp } from 'node:fs';
import { runCli } from './_runCli';

describe('pipeline secrets injection & masking', () => {
  it('injects secret into env and masks it in stored step output', async () => {
    // Isolate hub data dir
  const { createTempDir } = await import('./_tempCleanup');
  const dataDir = createTempDir('stackjet-hub-data-');
  process.env.STACKJET_HUB_DATA_DIR = dataDir;
  process.env.STACKJET_SERVER_KEY = 'test-server-key';

    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createPipeline, createPipelineRun, executePipelineRun, getPipelineRun, createRepoSecret } = store as any;

  const suffix = Math.random().toString(36).slice(2, 10);
  const uid = insertUser(`secuser_${suffix}@example.com`, `secuser_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, 'secrepo', 'private');
  createRepoSecret(repoId, 'MY_TOKEN', 'super_secret_token_456');
  // verify secret stored encrypted
  const rawDb = (store as any).load();
  const stored = rawDb.repo_secrets.find((s: any) => s.repo_id === repoId && s.key === 'MY_TOKEN');
  expect(stored.value_enc.includes('super_secret_token_456')).toBe(false);
  expect(stored.value_enc.startsWith('enc:v1:')).toBe(true);
    const pipeline = createPipeline(repoId, 'ci', ['manual'], { steps: [ { name: 'show', run: "node -e \"process.stdout.write('val:'+process.env.MY_TOKEN)\"" } ] });
    const run = createPipelineRun(pipeline.id, repoId, 'manual', [ { name: 'show', command: "node -e \"process.stdout.write('val:'+process.env.MY_TOKEN)\"" } ]);
    await executePipelineRun(run.id, process.cwd());
    const completed = getPipelineRun(repoId, pipeline.id, run.id);
    expect(completed.status === 'success' || completed.status === 'failed').toBe(true);
    const output = completed.steps[0].output || '';
    expect(output).toContain('val:');
    expect(output).toContain('val:***'); // masked
    expect(output).not.toContain('super_secret_token_456');
  });
});
