import { describe, it, expect } from 'bun:test';

describe('pipeline legacy secret (no server key)', () => {
  it('stores base64 (not enc:v1) and masks output', async () => {
    const { createTempDir } = await import('./_tempCleanup');
    const dataDir = createTempDir('stackjet-hub-data-');
    delete process.env.STACKJET_SERVER_KEY;
    process.env.STACKJET_HUB_DATA_DIR = dataDir;
    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createPipeline, createPipelineRun, executePipelineRun, getPipelineRun, createRepoSecret, load } = store as any;
    const suffix = Math.random().toString(36).slice(2,8);
    const uid = insertUser(`legacy_${suffix}@ex.com`, `legacy_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, `repo_legacy_${suffix}`, 'private');
    createRepoSecret(repoId, 'LEGACY_SECRET', 'legacy_value_12345');
    const pipeline = createPipeline(repoId, 'ci', ['manual'], { steps: [ { name: 'echo', run: 'node -e "console.log(process.env.LEGACY_SECRET)"' } ] });
    const run = createPipelineRun(pipeline.id, repoId, 'manual', [ { name: 'echo', command: 'node -e "console.log(process.env.LEGACY_SECRET)"' } ]);
    await executePipelineRun(run.id, process.cwd());
    const final = getPipelineRun(repoId, pipeline.id, run.id);
    expect(final.status).toBe('success');
    expect(final.steps[0].output.includes('legacy_value_12345')).toBe(false); // masked
    // secret stored base64
    const db = load();
    const rec = db.repo_secrets.find((s:any)=>s.repo_id===repoId && s.key==='LEGACY_SECRET');
    expect(rec.value_enc.startsWith('enc:v1:')).toBe(false);
  });
});
