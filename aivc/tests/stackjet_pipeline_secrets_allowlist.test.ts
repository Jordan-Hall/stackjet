import { describe, it, expect } from 'bun:test';

describe('pipeline per-step secret allowlist', () => {
  it('exposes only allowed secret to step', async () => {
    const { createTempDir } = await import('./_tempCleanup');
    const dataDir = createTempDir('stackjet-hub-data-');
    process.env.STACKJET_HUB_DATA_DIR = dataDir;
    process.env.STACKJET_SERVER_KEY = 'allowlist_key';
    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createPipeline, createPipelineRun, executePipelineRun, getPipelineRun, createRepoSecret } = store as any;
    const suffix = Math.random().toString(36).slice(2,8);
    const uid = insertUser(`al_${suffix}@ex.com`, `al_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, `repo_al_${suffix}`, 'private');
    createRepoSecret(repoId, 'ALLOW_ME', 'S3CRETVAL');
    createRepoSecret(repoId, 'BLOCK_ME', 'BLOCKVAL');
    const pipeline = createPipeline(repoId, 'ci', ['manual'], { steps: [ { name: 'allow', run: 'node -e "console.log(process.env.ALLOW_ME);console.log(process.env.BLOCK_ME?\'present\':\'absent\')"' } ], secrets: [ { stepName: 'allow', keys: ['ALLOW_ME'] } ] });
    const run = createPipelineRun(pipeline.id, repoId, 'manual', [ { name: 'allow', command: 'node -e "console.log(process.env.ALLOW_ME);console.log(process.env.BLOCK_ME?\'present\':\'absent\')"' } ]);
    await executePipelineRun(run.id, process.cwd());
    const final = getPipelineRun(repoId, pipeline.id, run.id);
    expect(final.status).toBe('success');
    const out = final.steps[0].output;
    expect(out.includes('S3CRETVAL')).toBe(false); // masked
    expect(/\*\*\*/.test(out)).toBe(true); // masking applied
    expect(out.includes('present')).toBe(false);
    expect(out.includes('absent')).toBe(true);
  });
});
