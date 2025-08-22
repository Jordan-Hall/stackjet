import { describe, it, expect } from 'bun:test';

describe('secret rotation', () => {
  it('rotates secret and sets rotated_at', async () => {
    const { createTempDir } = await import('./_tempCleanup');
    const dataDir = createTempDir('stackjet-hub-data-');
    process.env.STACKJET_HUB_DATA_DIR = dataDir;
    process.env.STACKJET_SERVER_KEY = 'rotation_key';
    const store = await import('../../stackjet-hub/src/lib/store');
    const { insertUser, createRepo, createRepoSecret, rotateRepoSecret, load } = store as any;
    const suffix = Math.random().toString(36).slice(2,8);
    const uid = insertUser(`rot_${suffix}@ex.com`, `rot_${suffix}`, null, 'hash');
    const repoId = createRepo('user', uid, `repo_rot_${suffix}`, 'private');
    createRepoSecret(repoId, 'ROT_ME', 'value1');
    const before = load().repo_secrets.find((s:any)=>s.repo_id===repoId && s.key==='ROT_ME');
    expect(before.rotated_at === null || before.rotated_at === undefined).toBe(true);
    rotateRepoSecret(repoId, 'ROT_ME', 'value2');
    const after = load().repo_secrets.find((s:any)=>s.repo_id===repoId && s.key==='ROT_ME');
    expect(after.rotated_at).toBeTruthy();
    expect(after.value_enc.includes('value1')).toBe(false);
  });
});
