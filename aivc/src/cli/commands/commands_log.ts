import { repoPaths, readRefs, readCommitObject } from '../../store';
import type { CLIContext } from '../cli_util';

interface LogEntry { id: string; parents: string[]; tree: string; author?: any; message?: string; timestamp?: number }

export async function handleLog(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'log') return false;
  const root = ctx.getCwd();
  const paths = repoPaths(root);
  const limitFlag = ctx.getFlag('limit') || ctx.getFlag('n');
  const limit = limitFlag ? Math.max(1, Number(limitFlag)) : 50;
  const refs = await readRefs(paths);
  let head = refs.headCommit || (refs as any).master || refs.main;
  if (!head) { ctx.print({ ok: true, commits: [] }); return true; }
  const out: LogEntry[] = [];
  const seen = new Set<string>();
  const queue: string[] = [head];
  while (queue.length && out.length < limit) {
    const id = queue.shift()!;
    if (seen.has(id)) continue; seen.add(id);
    try {
      const c = await readCommitObject(paths, id as any);
      out.push({ id: c.id as any, parents: c.parents as any, tree: c.tree as any, author: c.author as any, message: c.message, timestamp: (c as any).timestamp });
      for (const p of c.parents) queue.push(p as any);
    } catch {}
  }
  if (ctx.jsonMode) {
    ctx.print({ ok: true, commits: out });
  } else {
    for (const c of out) {
      const short = c.id.slice(0,7);
      const msg = (c.message || '').split(/\r?\n/)[0];
      console.log(`${short} ${msg}`);
    }
  }
  return true;
}
