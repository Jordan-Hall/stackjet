import { describe, it, expect } from 'bun:test';

describe('pipeline cancel mid execution', () => {
  it('cancels after first step succeeds', async () => {
    const { createTempDir } = await import('./_tempCleanup');
    const dataDir = createTempDir('stackjet-hub-data-');
    process.env.STACKJET_HUB_DATA_DIR = dataDir;
    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createPipeline, createPipelineRun, executePipelineRun, getPipelineRun, cancelPipelineRun } = store as any;
    const suffix = Math.random().toString(36).slice(2,8);
    const uid = insertUser(`cm_${suffix}@ex.com`, `cm_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, `repo_cm_${suffix}`, 'private');
    const pipeline = createPipeline(repoId, 'ci', ['manual'], { steps: [ { name: 'one', run: 'echo one' }, { name: 'two', run: 'node -e "setTimeout(()=>{},3000)"' } ] });
    const run = createPipelineRun(pipeline.id, repoId, 'manual', [ { name: 'one', command: 'echo one' }, { name: 'two', command: 'node -e "setTimeout(()=>{},3000)"' } ]);
    const execPromise = executePipelineRun(run.id, process.cwd());
    // Wait for first step to likely finish
    await new Promise(r => setTimeout(r, 400));
    cancelPipelineRun(run.id);
    await execPromise;
    const final = getPipelineRun(repoId, pipeline.id, run.id);
    expect(final.status).toBe('canceled');
    expect(final.steps[0].status === 'success').toBe(true);
    expect(final.steps[1].status === 'canceled' || final.steps[1].status === 'queued').toBe(true);
  });
});
