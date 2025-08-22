import { repoPaths, writeObject, listObjectsByType } from '../../store';
import type { CLIContext } from '../cli_util';
import { buildEmbeddings, topK, EmbeddingIndex } from '../../../embeddings';

interface EmbeddingObject extends EmbeddingIndex { id?: string; }

export async function handleEmbeddings(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'embeddings') return false;
  const sub = ctx.argv[3];
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  if (sub === 'build') {
    const dimFlag = ctx.getFlag('dim');
    const dim = dimFlag ? parseInt(dimFlag, 10) : 32;
    const idx = await buildEmbeddings(root, dim);
    const obj = await writeObject(paths, 'embedding', idx as any);
    ctx.print({ ok: true, id: obj.id, items: idx.items.length, dim: idx.dim, builtAt: idx.builtAt });
    return true;
  }
  if (sub === 'search') {
    const q = ctx.getFlag('query') || ctx.getFlag('q');
    if (!q) { ctx.print({ ok:false, error:'--query required' }); ctx.setExit(2); return true; }
    const kRaw = ctx.getFlag('k'); const k = kRaw ? parseInt(kRaw, 10) : 5;
    // load latest embedding object
    const objs = await listObjectsByType<EmbeddingObject>(paths, 'embedding');
    let latest: EmbeddingObject | undefined;
    for (const o of objs) {
      const payload: any = (o as any).payload;
      if (!latest || (payload.builtAt || 0) > (latest.builtAt || 0)) latest = payload as EmbeddingObject;
    }
    if (!latest) {
      latest = await buildEmbeddings(root, 32);
    }
    const results = topK(q, latest as EmbeddingIndex, k).map(r=>({ id: r.id, kind: r.kind, text: r.text }));
    ctx.print({ ok:true, query: q, k: results.length, results, source: latest.builtAt });
    return true;
  }
  ctx.print({ ok:false, error:'unknown embeddings subcommand' });
  ctx.setExit(2);
  return true;
}
