import { repoPaths, readTree, readBlob } from '../../store';
import type { CLIContext } from '../cli_util';
import { readRefs, readCommitObject } from '../../store';

// graph-build: lightweight dependency graph (JS/TS import edges) for current HEAD commit tree
export async function handleGraphBuild(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'graph-build') return false;
  const root = ctx.getCwd(); const paths = repoPaths(root);
  const refs = await readRefs(paths);
  if (!refs.headCommit) { ctx.print({ ok:false, error:'no head commit' }); ctx.setExit(2); return true; }
  const commit = await readCommitObject(paths, refs.headCommit as any);
  const tree = await readTree(paths, commit.tree as any);
  const edges: Array<{ from: string; to: string }> = [];
  const files: string[] = [];
  async function walk(t: any, prefix = ''): Promise<void> {
    for (const e of t.entries) {
      const full = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.type === 'tree') {
        const sub = await readTree(paths, e.id as any); await walk(sub, full);
      } else {
        if (/\.(tsx?|jsx?)$/i.test(full)) files.push(full);
      }
    }
  }
  await walk(tree);
  const importRe = /import\s+(?:[^'";]+?from\s+)?['"]([^'";]+)['"];?|require\(\s*['"]([^'";]+)['"]\s*\)/g;
  function resolveRel(from: string, spec: string): string | null {
    if (!spec.startsWith('./') && !spec.startsWith('../')) return null;
    const parts = from.split('/'); parts.pop();
    for (const seg of spec.split('/')) {
      if (seg === '.' || seg==='') continue; if (seg === '..') parts.pop(); else parts.push(seg);
    }
    let cand = parts.join('/');
    if (!/\.(tsx?|jsx?)$/i.test(cand)) cand += '.ts';
    return cand;
  }
  for (const f of files) {
    try {
      const parts = f.split('/');
      let t:any = tree; let id: string | null = null;
      for (let i=0;i<parts.length;i++) {
        const part = parts[i]!; const entry = t.entries.find((e:any)=>e.name===part);
        if (!entry) { id=null; break; }
        if (entry.type==='tree') { t = await readTree(paths, entry.id as any); }
        else { id = entry.id; }
      }
      if (!id) continue;
      const blob = await readBlob(paths, id as any);
      if (blob.encoding !== 'utf8') continue;
      const text = blob.content;
      importRe.lastIndex = 0; let m: RegExpExecArray | null;
      while ((m = importRe.exec(text))) {
        const spec = m[1] || m[2]; if (!spec) continue;
        const rel = resolveRel(f, spec); if (!rel) continue;
        edges.push({ from: f, to: rel });
      }
    } catch {}
  }
  ctx.print({ ok:true, files: files.length, edges });
  return true;
}
