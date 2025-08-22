// Embedding store placeholder. Pluggable backends forthcoming.
// For now we compute a trivial hash-based pseudo-vector for each file and symbol name
// to allow shape of future semantic search integrations.
import { buildIndex } from './indexer';
import { createHash } from 'node:crypto';

export interface EmbeddingRecord { id: string; vector: number[]; kind: 'file' | 'symbol'; text: string; }
export interface EmbeddingIndex { version: 1; dim: number; builtAt: number; items: EmbeddingRecord[]; }

function hashToVector(text: string, dim: number): number[] {
  const h = createHash('sha256').update(text).digest();
  const out: number[] = [];
  for (let i=0;i<dim;i++) out.push(h[i % h.length] / 255);
  return out;
}

export async function buildEmbeddings(root: string, dim = 32): Promise<EmbeddingIndex> {
  const idx = await buildIndex(root, {});
  const items: EmbeddingRecord[] = [];
  for (const f of idx.files) {
    items.push({ id: 'file:' + f.path, kind: 'file', text: f.path, vector: hashToVector(f.path, dim) });
    for (const s of f.symbols) {
      const text = `${s.name} in ${f.path}`;
      items.push({ id: `sym:${f.path}:${s.name}:${s.line}` , kind: 'symbol', text, vector: hashToVector(text, dim) });
    }
  }
  return { version: 1, dim, builtAt: idx.builtAt, items };
}

export function topK(query: string, emb: EmbeddingIndex, k = 5): EmbeddingRecord[] {
  const qv = hashToVector(query, emb.dim);
  const score = (a: number[], b: number[]) => {
    let dot = 0; let na = 0; let nb = 0;
    for (let i=0;i<a.length;i++) { dot += a[i]*b[i]; na += a[i]*a[i]; nb += b[i]*b[i]; }
    return dot / (Math.sqrt(na)*Math.sqrt(nb) + 1e-9);
  };
  return [...emb.items]
    .map(r => ({ r, s: score(qv, r.vector) }))
    .sort((a,b)=>b.s - a.s)
    .slice(0,k)
    .map(x=>x.r);
}
