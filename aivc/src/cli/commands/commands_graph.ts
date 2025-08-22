import { buildCodeGraph } from '../../../graph';
import type { CLIContext } from '../cli_util';

export async function handleGraph(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'graph') return false;
  const sub = ctx.argv[3];
  const root = ctx.getCwd();
  if (sub === 'build') {
    const g = await buildCodeGraph(root);
    if (ctx.jsonMode) ctx.print(g); else console.log(`Graph: ${g.nodes.length} nodes, ${g.edges.length} edges`);
    return true;
  }
  if (sub === 'query') {
    const search = ctx.getFlag('search');
    if (!search) { console.error('--search required'); ctx.setExit(2); return true; }
    const g = await buildCodeGraph(root);
    const hits = g.nodes.filter(n => (n.name || n.file || '').toLowerCase().includes(search.toLowerCase())).slice(0,25);
    ctx.print({ ok: true, hits });
    return true;
  }
  return false;
}
