import { repoPaths, snapshotWorkingTree, readRefs, writeRefs, diffTreesRecursive, readCommitObject, readTree, writeTree } from '../../store';
import type { CLIContext } from '../cli_util';
import { createCommit } from '../../repo';
import { classifyPath } from './commands_status';
import { readStage, clearStage } from '../../stage';

// save = snapshot + (optional auto message) + commit (if changes) returning commit id & tree
export async function handleSave(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'save') return false;
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  // Take working snapshot (full)
  const fullSnapshot = await snapshotWorkingTree(paths);
  // If staging has entries, construct a staged tree by overlaying staged paths onto base tree
  let tree = fullSnapshot;
  try {
    const stage = await readStage(root);
    if (stage.paths.length) {
      // Build staged tree:
      // 1. Load base commit tree (if any)
      let baseTreeId: string | null = null;
      try { const refs = await readRefs(paths); if (refs.headCommit) { const c = await readCommitObject(paths, refs.headCommit as any); baseTreeId = c.tree as any; } } catch {}
      if (!baseTreeId) {
        // No base commit; staged paths just subset of working snapshot
        const filtered = fullSnapshot.entries.filter(e=> stage.paths.some(p=> !p.includes('/') && p===e.name));
        tree = await writeTree(paths, filtered);
      } else {
        const baseTree = await readTree(paths, baseTreeId as any);
        // We only support top-level paths for MVP; deeper paths fall back to full snapshot subset if matches prefix
        const stagedTop = new Set(stage.paths.map(p=>p.split('/')[0]));
        const mergedEntries = baseTree.entries.map(e=> ({ ...e }));
        // Replace or add entries for staged top-level paths from working snapshot
        for (const e of fullSnapshot.entries) {
          if (stagedTop.has(e.name)) {
            const ix = mergedEntries.findIndex(m=>m.name===e.name);
            if (ix >=0) mergedEntries[ix] = e; else mergedEntries.push(e);
          }
        }
        tree = await writeTree(paths, mergedEntries);
      }
    }
  } catch {}
  const refs = await readRefs(paths);
  // If headCommit exists and points to a commit whose tree equals new snapshot, treat as no-op
  let unchanged = false;
  if (refs.headCommit) {
    try {
      const { readCommitObject } = await import('../../store');
      const c = await readCommitObject(paths, refs.headCommit as any);
      if ((c as any).tree === tree.id) unchanged = true;
    } catch {}
  }
  if (unchanged) {
    ctx.print({ ok: true, unchanged: true, tree: tree.id, commit: refs.headCommit, staged: false });
    return true;
  }
  let message = ctx.getFlag('message') || ctx.getFlag('m');
  if (!message) {
    // Derive auto message by diffing previous head commit (if any) against new snapshot
    let changes: Array<{ path: string; kind: 'add' | 'delete' | 'modify' }> = [];
    if (refs.headCommit) {
      try {
        const headCommit = await readCommitObject(paths, refs.headCommit as any);
        changes = await diffTreesRecursive(paths, headCommit.tree as any, tree.id as any);
      } catch {}
    }
    // Classify & summarize
    interface CatAgg { adds: number; deletes: number; modifies: number; }
    const cat: Record<string, CatAgg> = {};
    let adds = 0, deletes = 0, modifies = 0;
    for (const c of changes) {
      if (c.kind === 'add') adds++; else if (c.kind === 'delete') deletes++; else modifies++;
      const bucket = classifyPath(c.path);
      const agg = cat[bucket] || (cat[bucket] = { adds:0, deletes:0, modifies:0 });
      if (c.kind === 'add') agg.adds++; else if (c.kind==='delete') agg.deletes++; else agg.modifies++;
    }
    // Determine conventional prefix heuristic
    // feat: if any code adds; refactor: if code modifies only; docs/test/config specialized if only that category; chore: fallback
    const hasCode = !!cat['code'];
    const codeAdds = cat['code']?.adds ?? 0;
    const onlyDocs = Object.keys(cat).length > 0 && Object.keys(cat).every(k=>k==='docs');
    const onlyTests = Object.keys(cat).length > 0 && Object.keys(cat).every(k=>k==='tests');
    const onlyConfig = Object.keys(cat).length > 0 && Object.keys(cat).every(k=>k==='config');
    const prefix = onlyDocs ? 'docs' : onlyTests ? 'test' : onlyConfig ? 'chore' : (codeAdds>0 ? 'feat' : (hasCode ? 'refactor' : 'chore'));
    // Build concise subject
    const parts: string[] = [];
    if (adds) parts.push(`+${adds}`);
    if (modifies) parts.push(`~${modifies}`);
    if (deletes) parts.push(`-${deletes}`);
    const catTop = Object.entries(cat).sort((a,b)=> (b[1].adds + b[1].modifies + b[1].deletes) - (a[1].adds + a[1].modifies + a[1].deletes)).slice(0,2).map(([k,v])=>`${k}`);
    const scope = catTop.length ? `(${catTop.join(',')})` : '';
    const summary = parts.length ? parts.join('/') : 'no changes';
    message = `${prefix}${scope}: ${summary}`;
  }
  const authorName = ctx.getFlag('author') || 'cli';
  const commit = await createCommit(paths, tree.id as any, { name: authorName }, message);
  // update legacy head tree pointer for compatibility
  const refs2 = await readRefs(paths); (refs2 as any).head = tree.id; await writeRefs(paths, refs2);
  // Clear stage after successful commit
  try { await clearStage(root); } catch {}
  ctx.print({ ok: true, unchanged: false, tree: tree.id, commit: commit.id, message, staged: true });
  return true;
}
