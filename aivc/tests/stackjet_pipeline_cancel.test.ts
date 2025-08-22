import { describe, it, expect } from 'bun:test';

describe('pipeline cancel', () => {
  it('cancels a running pipeline run', async () => {
    const { createTempDir } = await import('./_tempCleanup');
    const dataDir = createTempDir('stackjet-hub-data-');
    process.env.STACKJET_HUB_DATA_DIR = dataDir;
    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createPipeline, createPipelineRun, executePipelineRun, getPipelineRun, cancelPipelineRun } = store as any;
    const suffix = Math.random().toString(36).slice(2,8);
    const uid = insertUser(`cancel_${suffix}@ex.com`, `cancel_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, `repo_cancel_${suffix}`, 'private');
    const pipeline = createPipeline(repoId, 'ci', ['manual'], { steps: [ { name: 'sleep', run: "node -e \"setTimeout(()=>{},3000)\"" } ] });
    const run = createPipelineRun(pipeline.id, repoId, 'manual', [ { name: 'sleep', command: "node -e \"setTimeout(()=>{},3000)\"" } ]);
    const execPromise = executePipelineRun(run.id, process.cwd());
    await new Promise(r => setTimeout(r, 150));
    const mid = getPipelineRun(repoId, pipeline.id, run.id);
    expect(mid.status === 'running' || mid.status === 'queued').toBe(true);
    const canceled = cancelPipelineRun(run.id);
    expect(canceled).toBe(true);
    await execPromise;
    const final = getPipelineRun(repoId, pipeline.id, run.id);
    expect(final.status).toBe('canceled');
    expect(final.steps[0].status === 'canceled' || final.steps[0].status === 'failed' || final.steps[0].status === 'success').toBe(true);
  });
});
