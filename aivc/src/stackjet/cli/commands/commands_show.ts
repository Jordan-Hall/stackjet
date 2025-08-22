import { repoPaths, readRefs, readCommitObject, snapshotWorkingTree, readBlob, readTree } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleShow(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'show') return false;
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  const file = ctx.getFlag('path');
  if (!file) { ctx.print({ error: 'path_required' }); ctx.setExit(2); return true; }
  const commitId = ctx.getFlag('commit');
  const mode = ctx.getFlag('mode') || (commitId ? 'commit' : 'current'); // 'base' | 'current' | 'commit'
  let targetTree: string | undefined;
  if (commitId) {
    try { const c = await readCommitObject(paths, commitId as any); targetTree = c.tree; } catch { ctx.print({ error: 'commit_not_found' }); ctx.setExit(2); return true; }
  } else if (mode === 'current') {
    const snap = await snapshotWorkingTree(paths); targetTree = snap.id;
  } else {
    const refs = await readRefs(paths);
    if (refs.headCommit) { try { const c = await readCommitObject(paths, refs.headCommit as any); targetTree = c.tree; } catch {} }
    else if ((refs as any).head) { targetTree = (refs as any).head; }
  }
  if (!targetTree) { ctx.print({ error: 'no_tree' }); ctx.setExit(2); return true; }
  const segments = file.replace(/^\/+/, '').split('/').filter(Boolean);
  let treeId: any = targetTree; let foundBlob: string | undefined;
  for (let i=0;i<segments.length;i++) {
    const seg = segments[i]!;
    const t = await readTree(paths, treeId);
    const entry = t.entries.find(e=>e.name===seg);
    if (!entry) break;
    if (entry.type === 'tree') treeId = entry.id;
    else if (entry.type === 'blob') {
      if (i === segments.length -1) foundBlob = entry.id; else break;
    }
  }
  if (!foundBlob) { ctx.print({ error: 'not_found' }); ctx.setExit(2); return true; }
  const blob = await readBlob(paths, foundBlob as any);
  if (blob.encoding !== 'utf8') { ctx.print({ error: 'binary_not_supported' }); ctx.setExit(2); return true; }
  ctx.print({ ok: true, path: file, mode, commit: commitId || undefined, blob: foundBlob, content: blob.content });
  return true;
}
