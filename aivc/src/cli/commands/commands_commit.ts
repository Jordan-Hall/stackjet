import { repoPaths } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleCommit(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'commit') return false;
  const root = ctx.getCwd(); const paths = repoPaths(root); const tree = ctx.getFlag('tree'); const message = ctx.getFlag('message'); if (!tree) { ctx.print({ error: '--tree required' }); ctx.setExit(2); return true; } const { createCommit } = await import('../../repo'); const c = await createCommit(paths, tree as any, { name: 'cli' }, message ?? 'commit'); ctx.print({ id: c.id }); return true;
}

// Revert: create inverse of a commit vs its first parent
export async function handleRevert(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'revert') return false;
  const target = ctx.getFlag('commit') || ctx.argv[1];
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  if (!target) { ctx.print({ error: 'commit_required', usage: 'stackjet revert --commit <id>' }); ctx.setExit(2); return true; }
  const { readCommitObject } = await import('../../store');
  const { createCommit } = await import('../../repo');
  try {
    const commit = await readCommitObject(paths, target as any);
    if (!commit.parents || !commit.parents.length) { ctx.print({ error: 'no_parent', message: 'Cannot revert root commit' }); ctx.setExit(2); return true; }
    const parentId = commit.parents[0] as any;
    const parent = await readCommitObject(paths, parentId);
    // We need to reconstruct a new tree that applies inverse of diff(commit.parent.tree -> commit.tree)
    // Simplicity: snapshot current working tree must match head commit.tree else abort (to avoid complex 3-way)
    const refsMod = await import('../../store');
    const refs = await refsMod.readRefs(paths);
    if (refs.headCommit && refs.headCommit !== commit.id) {
      // ensure target commit is HEAD for now
      if (refs.headCommit !== commit.id) { ctx.print({ error: 'not_head', message: 'Revert currently only supports HEAD commit' }); ctx.setExit(2); return true; }
    }
    // Strategy: produce a synthetic tree equal to parent.tree (undo entire commit). This is equivalent to git revert only for pure squash diff (no conflicts) but loses intermediate merges - acceptable MVP.
    const newTreeId = parent.tree; // revert to parent's tree snapshot
    const revertMsg = ctx.getFlag('message') || `revert: ${commit.message?.split(/\r?\n/)[0] || commit.id.slice(0,7)}`;
    const newCommit = await createCommit(paths, newTreeId as any, { name: 'cli' }, revertMsg, [commit.id as any]);
    ctx.print({ ok: true, commit: newCommit.id, tree: newTreeId, reverted: commit.id });
  } catch (e:any) {
    ctx.print({ error: 'revert_failed', message: e?.message || String(e) }); ctx.setExit(2);
  }
  return true;
}
