import { describe, it, expect } from 'bun:test';

describe('pipeline cancel queued', () => {
  it('cancels before execution starts', async () => {
    const { createTempDir } = await import('./_tempCleanup');
    const dataDir = createTempDir('stackjet-hub-data-');
    process.env.STACKJET_HUB_DATA_DIR = dataDir;
    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createPipeline, createPipelineRun, getPipelineRun, cancelPipelineRun } = store as any;
    const suffix = Math.random().toString(36).slice(2,8);
    const uid = insertUser(`cq_${suffix}@ex.com`, `cq_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, `repo_cq_${suffix}`, 'private');
    const pipeline = createPipeline(repoId, 'ci', ['manual'], { steps: [ { name: 'sleep', run: 'node -e "setTimeout(()=>{},2000)"' } ] });
    const run = createPipelineRun(pipeline.id, repoId, 'manual', [ { name: 'sleep', command: 'node -e "setTimeout(()=>{},2000)"' } ]);
    // Cancel while still queued
    const canceled = cancelPipelineRun(run.id);
    expect(canceled).toBe(true);
    const final = getPipelineRun(repoId, pipeline.id, run.id);
    expect(final.status).toBe('canceled');
    expect(final.steps[0].status).toBe('queued'); // not started
  });
});
