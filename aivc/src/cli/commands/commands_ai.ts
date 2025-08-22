import { repoPaths, snapshotWorkingTree, readRefs, writeRefs } from '../../store';
import { askQuestion } from '../../../ai';
import { buildIndex } from '../../../indexer';
import { writeTrace } from '../../../trace';
import { FSObjectStore } from '../../../storage/fsStore';
import crypto from 'node:crypto';
import type { CLIContext } from '../cli_util';

export async function handleAI(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'ai') return false;
  const sub = ctx.argv[3];
  const root = ctx.getCwd();
  if (sub === 'ask') {
    const q = ctx.getFlag('question');
    if (!q) { console.error('--question required'); ctx.setExit(2); return true; }
    const kRaw = ctx.getFlag('k');
    const k = kRaw ? parseInt(kRaw, 10) : undefined;
    const res = await askQuestion(root, q, { k });
    ctx.print({ ok: true, answer: res.answer, traceId: res.traceId, context: res.context });
    return true;
  }
  if (sub === 'commit') {
    const q = ctx.getFlag('question');
    const message = ctx.getFlag('message') || 'ai-intent';
    if (!q) { console.error('--question required'); ctx.setExit(2); return true; }
    const paths = repoPaths(root);
    const tree = await snapshotWorkingTree(paths);
    const refs = await readRefs(paths); refs.head = tree.id; await writeRefs(paths, refs);
    const res = await askQuestion(root, q, {});
    const { createCommit } = await import('../../repo');
    const c = await createCommit(paths, tree.id as any, { name: 'ai' }, `${message}\ntrace:${res.traceId}`);
    ctx.print({ ok: true, commit: c.id, traceId: res.traceId, answer: res.answer });
    return true;
  }
  if (sub === 'review') {
    const paths = repoPaths(root);
    const refs = await readRefs(paths);
    const beforeTreeId = (refs as any).headCommit || refs.head || null;
    const currentTree = await snapshotWorkingTree(paths);
    const changes: any[] = [];
    if (beforeTreeId) {
      const { diffTreesRecursive } = await import('../../store');
      try { const diff = await diffTreesRecursive(paths, beforeTreeId as any, currentTree.id as any); changes.push(...diff); } catch {}
    }
    const added = changes.filter(c=>c.kind==='add').length;
    const modified = changes.filter(c=>c.kind==='modify').length;
    const removed = changes.filter(c=>c.kind==='remove').length;
    const idx = await buildIndex(root, { maxFileSize: 256*1024 });
    const changedFiles = new Set<string>();
    for (const c of changes) { if (c.path) changedFiles.add(c.path); }
    const impactedSymbols: string[] = [];
    for (const f of idx.files) {
      if (changedFiles.has(f.path)) {
        for (const s of f.symbols.slice(0, 5)) impactedSymbols.push(s.name);
      }
    }
    const summaryLines = [
      `Files: +${added} ~${modified} -${removed}`,
      impactedSymbols.length ? `Symbols: ${impactedSymbols.slice(0,10).join(', ')}` : 'Symbols: (none detected)'
    ];
    const answer = summaryLines.join('\n');
    const objects = new FSObjectStore(paths.objects);
    const trace = {
      id: crypto.randomUUID(),
      model: 'placeholder-local-review',
      steps: [
        { id: crypto.randomUUID(), role: 'user', content: 'review', timestamp: Math.floor(Date.now()/1000) },
        { id: crypto.randomUUID(), role: 'assistant', content: answer, timestamp: Math.floor(Date.now()/1000) }
      ],
      inputDigest: '0'.repeat(64),
      metadata: { added, modified, removed, impactedSymbols }
    } as any;
    const traceId = await writeTrace(objects, trace);
    ctx.print({ ok: true, summary: answer, traceId, added, modified, removed, impactedSymbols });
    return true;
  }
  return false;
}
