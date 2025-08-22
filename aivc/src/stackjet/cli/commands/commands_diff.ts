import { repoPaths } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleDiff(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'diff') return false;
  const a = ctx.getFlag('a');
  const b = ctx.getFlag('b');
  const fromBranch = ctx.getFlag('from');
  const toBranch = ctx.getFlag('to');
  const fromCommit = ctx.getFlag('fromCommit');
  const toCommit = ctx.getFlag('toCommit');
  const filePath = ctx.getFlag('path'); // optional single file diff within trees
  const contextLines = (() => { const c = ctx.getFlag('context'); if (!c) return undefined; const n = Number(c); return Number.isFinite(n) && n >= 0 ? n : undefined; })();
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  const { diffTreesRecursive, readRefs, readCommitObject, readBlob, diffText, readTree } = await import('../../store');
  let aTree:any = a; let bTree:any = b;
  if ((!a || !b) && fromBranch && toBranch) {
    const refs = await readRefs(paths);
    const fCommit = (refs as any).branches?.[fromBranch];
    const tCommit = (refs as any).branches?.[toBranch];
    if (!fCommit || !tCommit) { ctx.print({ error: 'branch_not_found' }); ctx.setExit(2); return true; }
    const fromCommitObj = await readCommitObject(paths, fCommit as any);
    const toCommitObj = await readCommitObject(paths, tCommit as any);
    aTree = fromCommitObj.tree; bTree = toCommitObj.tree;
  }
  if ((!aTree || !bTree) && fromCommit && toCommit) {
    try {
      const fromCommitObj = await readCommitObject(paths, fromCommit as any);
      const toCommitObj = await readCommitObject(paths, toCommit as any);
      aTree = fromCommitObj.tree; bTree = toCommitObj.tree;
    } catch (e:any) {
      ctx.print({ error: 'commit_not_found', message: e?.message || String(e) }); ctx.setExit(2); return true;
    }
  }
  if (!aTree || !bTree) { ctx.print({ error: 'missing_ids', hint: 'use --a/--b or --from/--to (branches) or --fromCommit/--toCommit (commit ids)' }); ctx.setExit(2); return true; }

  function findEntry(tree: any, rel: string): any | undefined { return tree.entries.find((e:any)=>e.name===rel); }
  async function resolveFile(treeId: string, relPath: string): Promise<{ blob?: string; type?: string }> {
    const segs = relPath.replace(/^\/+/, '').split('/').filter(Boolean);
    let currentId: string = treeId;
    for (let i=0;i<segs.length;i++) {
      const t = await readTree(paths, currentId as any);
      const e = t.entries.find(e=>e.name===segs[i]);
      if (! e) return {};
      if (e.type==='blob') {
        if (i === segs.length -1) return { blob: e.id, type: 'blob' }; else return {};
      } else {
        currentId = e.id;
      }
    }
    return {};
  }

  if (filePath) {
    // single file diff
    const aFile = await resolveFile(aTree, filePath);
    const bFile = await resolveFile(bTree, filePath);
    if (!aFile.blob && !bFile.blob) { ctx.print({ error: 'file_not_found' }); ctx.setExit(2); return true; }
    if (!aFile.blob) { // added
      if (bFile.blob) {
        const blobB = await readBlob(paths, bFile.blob as any);
        if (blobB.encoding==='utf8') ctx.print({ path: filePath, kind: 'add', b: bFile.blob, hunks: [{ aStart:0,aLines:0,bStart:1,bLines: blobB.content.split(/\r?\n/).length, lines: blobB.content.split(/\r?\n/).map(l=>'+'+l) }] });
        else ctx.print({ path: filePath, kind: 'add', b: bFile.blob, binary: true });
        return true;
      }
    } else if (!bFile.blob) { // deleted
      const blobA = await readBlob(paths, aFile.blob as any);
      if (blobA.encoding==='utf8') ctx.print({ path: filePath, kind: 'delete', a: aFile.blob, hunks: [{ aStart:1,aLines: blobA.content.split(/\r?\n/).length,bStart:0,bLines:0, lines: blobA.content.split(/\r?\n/).map(l=>'-'+l) }] });
      else ctx.print({ path: filePath, kind: 'delete', a: aFile.blob, binary: true });
      return true;
    } else {
      if (aFile.blob === bFile.blob) { ctx.print({ path: filePath, kind: 'equal' }); return true; }
      const blobA = await readBlob(paths, aFile.blob as any);
      const blobB = await readBlob(paths, bFile.blob as any);
      if (blobA.encoding==='utf8' && blobB.encoding==='utf8') {
        let hunks = diffText(blobA.content, blobB.content);
        if (typeof contextLines === 'number') {
          hunks = compressHunks(hunks, contextLines, blobA.content, blobB.content);
        }
        ctx.print({ path: filePath, kind: 'modify', a: aFile.blob, b: bFile.blob, hunks, context: contextLines });
      } else {
        ctx.print({ path: filePath, kind: 'modify', a: aFile.blob, b: bFile.blob, binary: true });
      }
      return true;
    }
  }

  const changes = await diffTreesRecursive(paths, aTree as any, bTree as any);
  const out:any[] = [];
  for (const ch of changes) {
    if (ch.kind==='modify' && ch.a && ch.b) {
      try {
        const blobA = await readBlob(paths, ch.a as any);
        const blobB = await readBlob(paths, ch.b as any);
        if (blobA.encoding==='utf8' && blobB.encoding==='utf8') {
          let hunks = diffText(blobA.content, blobB.content);
          if (typeof contextLines === 'number') {
            hunks = compressHunks(hunks, contextLines, blobA.content, blobB.content);
          }
          out.push({ ...ch, hunks, context: contextLines }); continue;
        }
      } catch {}
    }
    out.push(ch);
  }
  ctx.print({ changes: out, context: contextLines });
  return true;
}

// Compress a single full-file hunk into multiple context-limited hunks.
// Current diffText returns at most one hunk with full file lines. We project that into slices.
function compressHunks(hunks: any[], context: number, aText: string, bText: string) {
  if (!hunks.length) return hunks;
  const h = hunks[0];
  // Each line prefixed with ' ', '+', '-' in order.
  const lines: string[] = h.lines;
  // Identify indices of changed lines.
  const changed: number[] = [];
  for (let i=0;i<lines.length;i++) { const c = lines[i][0]; if (c === '+' || c === '-') changed.push(i); }
  if (!changed.length) return [];
  // Merge neighboring changed lines into clusters separated by > context*2 gap to allow context slices.
  interface Cluster { start: number; end: number }
  const clusters: Cluster[] = []; let cur: Cluster | null = null;
  for (const ix of changed) {
    if (!cur) { cur = { start: ix, end: ix }; continue; }
    if (ix <= cur.end + (context * 2) + 1) { cur.end = ix; }
    else { clusters.push(cur); cur = { start: ix, end: ix }; }
  }
  if (cur) clusters.push(cur);
  const out: any[] = [];
  // Need to recompute aStart/aLines/bStart/bLines for each slice.
  // We'll reconstruct partial line sets; for simplicity we will not recalc accurate original line numbers beyond approximations.
  // Approximation: derive mapping by walking lines counting aLine/bLine numbers.
  const aLineNums: number[] = []; const bLineNums: number[] = [];
  let aCounter = 1; let bCounter = 1;
  for (const l of lines) {
    const tag = l[0];
    aLineNums.push(aCounter);
    bLineNums.push(bCounter);
    if (tag === ' '){ aCounter++; bCounter++; }
    else if (tag === '+') { bCounter++; }
    else if (tag === '-') { aCounter++; }
  }
  for (const c of clusters) {
    const sliceStart = Math.max(0, c.start - context);
    const sliceEnd = Math.min(lines.length -1, c.end + context);
    const slice = lines.slice(sliceStart, sliceEnd + 1);
    const aStart = aLineNums[sliceStart];
    const bStart = bLineNums[sliceStart];
    // Count aLines/bLines within slice from tags
    let aLines = 0, bLines = 0;
    for (const l of slice) { const tag = l[0]; if (tag === ' ' || tag === '-') aLines++; if (tag === ' ' || tag === '+') bLines++; }
    out.push({ aStart, aLines, bStart, bLines, lines: slice });
  }
  return out;
}
