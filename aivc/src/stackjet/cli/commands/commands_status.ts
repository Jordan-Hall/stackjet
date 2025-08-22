import { repoPaths, readRefs, readCommitObject, snapshotWorkingTree, diffTreesRecursive, readTree } from '../../store';
import { readStage } from '../../stage';
import type { CLIContext } from '../cli_util';

interface ClassifiedChange {
  path: string;
  kind: 'add' | 'delete' | 'modify';
  category: string;
  a?: string; // old id
  b?: string; // new id
}

// Heuristic classification buckets to give a semantic overview beyond raw git-style status.
export function classifyPath(p: string): string {
  const lower = p.toLowerCase();
  // Documentation
  if (/(^|\/)readme(\.|$)/i.test(p) || /(^|\/)docs?\//i.test(lower) || /\.md$/i.test(p)) return 'docs';
  // Tests
  if (/(^|\/)tests?\//i.test(lower) || /(^|\/)__tests__\//i.test(lower) || /(^|\/)test\//i.test(lower) || /\.test\.[jt]sx?$/.test(lower)) return 'tests';
  // Config / meta
  if (/\b(package\.json|tsconfig.*\.json|tsconfig\.json|bun\.fig|bun\.toml|\.eslintrc|eslint\.config\.|\.prettierrc|prettier\.config\.|tailwind\.config\.|postcss\.config\.|jest\.config\.|vitest\.config\.|dockerfile|compose\.ya?ml)$/i.test(lower)) return 'config';
  if (/^\.?(github|vscode)\//.test(lower)) return 'config';
  // Assets (images/fonts/media)
  if (/(\.(png|jpe?g|gif|svg|webp|ico|icns|ttf|otf|woff2?|mp4|mp3|wav|ogg))$/i.test(lower)) return 'assets';
  // Scripts / tooling
  if (/(^|\/)scripts?\//i.test(lower) || /(^|\/)tools?\//i.test(lower)) return 'tooling';
  // Source code (default fallback) - treat typical src/ or app/ paths
  if (/^(src|lib|app|server|client)\//i.test(p)) return 'code';
  return 'other';
}

export async function handleStatus(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'status') return false;
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  // Determine base tree: prefer headCommit -> commit.tree, else legacy refs.head (tree id), else empty synthetic tree (no changes)
  let baseTree: string | undefined;
  try {
    const refs = await readRefs(paths);
    if (refs.headCommit) {
      try { const commit = await readCommitObject(paths, refs.headCommit as any); baseTree = commit.tree; } catch {}
    } else if ((refs as any).head) {
      // legacy direct tree id
      baseTree = (refs as any).head;
    }
  } catch {}

  // Snapshot current working directory
  const currentTree = await snapshotWorkingTree(paths);

  let changes: Array<{ path: string; kind: 'add' | 'delete' | 'modify'; a?: string; b?: string }> = [];
  if (baseTree) {
    try {
      changes = await diffTreesRecursive(paths, baseTree as any, currentTree.id as any);
    } catch (e:any) {
      ctx.print({ error: 'diff_failed', message: e?.message || String(e) });
      ctx.setExit(2); return true;
    }
  } else {
    // No base -> treat everything as add by walking current tree entries recursively
    // (Future enhancement: materialize tree & list all entries; for now show empty diff meaning clean base)
  }

  // Classify
  const classified: ClassifiedChange[] = changes.map(ch => ({ ...ch, category: classifyPath(ch.path) }));
  const counts = {
    total: classified.length,
    adds: classified.filter(c=>c.kind==='add').length,
    deletes: classified.filter(c=>c.kind==='delete').length,
    modifies: classified.filter(c=>c.kind==='modify').length,
  };
  const byCategory: Record<string, { adds: number; deletes: number; modifies: number; total: number }> = {};
  for (const c of classified) {
    const bucket = byCategory[c.category] || (byCategory[c.category] = { adds:0, deletes:0, modifies:0, total:0 });
    bucket.total++;
    if (c.kind==='add') bucket.adds++;
    else if (c.kind==='delete') bucket.deletes++;
    else if (c.kind==='modify') bucket.modifies++;
  }

  // Identify staged subset
  let staged: string[] = [];
  try { const s = await readStage(root); staged = s.paths; } catch {}
  const jsonOut = { ok: true, baseTree: baseTree || null, currentTree: currentTree.id, counts, byCategory, changes: classified, staged };
  const human = ctx.args.includes('--human');
  if (human && !ctx.jsonMode) {
    const lines: string[] = [];
    lines.push(`Base: ${baseTree ? baseTree : '(none)'}`);
    lines.push(`Current: ${currentTree.id}`);
    lines.push(`Changes: ${counts.total} (add:${counts.adds} modify:${counts.modifies} delete:${counts.deletes})`);
    const catEntries = Object.entries(byCategory).sort((a,b)=>b[1].total - a[1].total);
    if (catEntries.length) {
      lines.push('Categories:');
      for (const [cat, v] of catEntries) {
        lines.push(`  ${cat}: ${v.total} (a:${v.adds} m:${v.modifies} d:${v.deletes})`);
      }
    }
    const show = classified.slice(0, 20);
    if (show.length) {
      lines.push('Files:');
      for (const c of show) {
        const sym = c.kind === 'add' ? '+' : c.kind === 'delete' ? '-' : '~';
        lines.push(`  ${sym} ${c.path} [${c.category}]`);
      }
      if (classified.length > show.length) lines.push(`  ... (${classified.length - show.length} more)`);
    }
    console.log(lines.join('\n'));
  } else {
    ctx.print(jsonOut);
  }
  return true;
}
