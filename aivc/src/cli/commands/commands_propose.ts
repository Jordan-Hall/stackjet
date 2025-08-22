import { repoPaths, materializeTreeToMap, writeProposalFiles, listObjectsByType } from '../../store';
import { createProposal } from '../../repo';
import type { CLIContext } from '../cli_util';
import type { Proposal, ObjectId } from '../../types';

export async function handlePropose(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'propose') return false;
  const sub = ctx.argv[3]; const root = ctx.getCwd(); const paths = repoPaths(root);
  if (sub === 'create') { const title = ctx.getFlag('title'); const base = ctx.getFlag('base') as ObjectId | undefined; const head = ctx.getFlag('head') as ObjectId | undefined; if (!title || !base || !head) { ctx.print({ error: 'missing --title, --base, or --head' }); ctx.setExit(2); return true; } try { const { resolveTreeId } = await import('../../store'); const bTree = await resolveTreeId(paths, base); const hTree = await resolveTreeId(paths, head); if (!bTree || !hTree) { ctx.print({ error: 'invalid base/head id' }); ctx.setExit(2); return true; } } catch {} const baseFiles = await materializeTreeToMap(paths, base); const headFiles = await materializeTreeToMap(paths, head); const prop = await createProposal(paths, title, [], { name: 'cli' }); await writeProposalFiles(paths, prop.id, baseFiles, headFiles, { baseTreeId: base, headTreeId: head }); ctx.print({ id: prop.id }); return true; }
  if (sub === 'list') { const objs = await listObjectsByType<Proposal>(paths, 'proposal'); ctx.print(objs.map(o=>o.payload)); return true; }
  if (sub === 'show') { const id = ctx.getFlag('id'); if (!id) { console.error('--id required'); ctx.setExit(2); return true; } const objs = await listObjectsByType<Proposal>(paths, 'proposal'); const found = objs.find(o=>o.id===id || o.payload.id===id); ctx.print(found?.payload ?? null); return true; }
  return true;
}
