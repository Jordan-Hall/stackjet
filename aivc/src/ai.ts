// High-level AI helpers: question answering scaffold using index + embeddings + trace capture.
import { buildEmbeddings, topK } from './embeddings';
import { FSObjectStore } from './storage/fsStore';
import { writeTrace } from './trace';

export interface AskOptions { k?: number; }

export async function askQuestion(root: string, question: string, opts: AskOptions = {}): Promise<{ answer: string; context: { id: string; text: string; }[]; traceId: string; }> {
  const emb = await buildEmbeddings(root);
  const k = opts.k ?? 5;
  const hits = topK(question, emb, k);
  // Placeholder model: echo question & top contexts.
  const context = hits.map(h => ({ id: h.id, text: h.text }));
  const answer = `Q: ${question}\nRelevant (${context.length}):\n` + context.map(c=>`- ${c.text}`).join('\n');
  const objects = new FSObjectStore(root + '/.stackjet/objects');
  const trace = {
    id: crypto.randomUUID(),
    model: 'placeholder-local-echo',
    steps: [
      { id: crypto.randomUUID(), role: 'user', content: question, timestamp: Math.floor(Date.now()/1000) },
      { id: crypto.randomUUID(), role: 'assistant', content: answer, timestamp: Math.floor(Date.now()/1000) }
    ],
    inputDigest: '0'.repeat(64),
    metadata: { retrieved: context.length }
  } as const;
  const traceId = await writeTrace(objects, trace as any);
  return { answer, context, traceId };
}
