import { repoPaths } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleOrigin(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'origin') return false;
  const sub = ctx.argv[3]; const root = ctx.getCwd(); const paths = repoPaths(root); const id = ctx.getFlag('id');
  if (sub === 'add') { const url = ctx.getFlag('url'); const name = ctx.getFlag('name'); if (!id || !url) { ctx.print({ error: '--id and --url required' }); ctx.setExit(2); return true; } const { readOrigins, writeOrigins } = await import('../../auth'); const list = await readOrigins(paths); if (list.some(o=>o.id===id)) { ctx.print({ error: 'origin exists' }); ctx.setExit(2); return true; } const rec:any={ id, url }; if (typeof name==='string') rec.name=name; list.push(rec); await writeOrigins(paths, list); ctx.print({ ok: true }); return true; }
  if (sub === 'list') { const { readOrigins } = await import('../../auth'); const list = await readOrigins(paths); ctx.print(list); return true; }
  if (sub === 'remove') { if (!id) { ctx.print({ error: '--id required' }); ctx.setExit(2); return true; } const { readOrigins, writeOrigins, readConfig, writeConfig } = await import('../../auth'); const list = await readOrigins(paths); const filtered = list.filter(o=>o.id!==id); await writeOrigins(paths, filtered); const cfg = await readConfig(paths); if ((cfg as any).activeOriginId === id) { delete (cfg as any).activeOriginId; await writeConfig(paths, cfg); } ctx.print({ ok: true }); return true; }
  if (sub === 'use') { if (!id) { ctx.print({ error: '--id required' }); ctx.setExit(2); return true; } const { setActiveOrigin, readOrigins } = await import('../../auth'); const list = await readOrigins(paths); if (!list.some(o=>o.id===id)) { ctx.print({ error: 'origin not found' }); ctx.setExit(2); return true; } const cfg = await setActiveOrigin(paths, id); ctx.print(cfg); return true; }
  return true;
}
