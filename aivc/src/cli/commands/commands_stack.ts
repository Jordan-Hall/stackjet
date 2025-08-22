import { repoPaths, listObjectsByType, readProposalFiles } from '../../store';
import { createStack } from '../../repo';
import type { CLIContext } from '../cli_util';
import type { Proposal, Stack, ObjectId } from '../../types';

function parseItems(getFlag: (n:string)=>string|undefined): ObjectId[] { return (getFlag('items')?.split(',').map(s=>s.trim()) ?? []) as ObjectId[]; }

export async function handleStack(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'stack') return false;
  const sub = ctx.argv[3]; const root = ctx.getCwd(); const paths = repoPaths(root);
  if (sub === 'create') { const name = ctx.getFlag('name') ?? 'stack'; const items = parseItems(ctx.getFlag); const st = await createStack(paths, name, items, { name: 'cli' }); ctx.print({ id: st.id }); return true; }
  if (sub === 'validate') { const items = parseItems(ctx.getFlag); const snaps = new Map<ObjectId, { base: Record<string,string>; head: Record<string,string> }>(); for (const id of items) { const files = await readProposalFiles(paths, id); if (files) snaps.set(id, files); } const objs = await listObjectsByType<Proposal>(paths, 'proposal'); const map = new Map<ObjectId, Proposal>(objs.map(o=>[o.id, o.payload] as const)); const { canMergeStackAllAccepted } = await import('../../stack'); const res = canMergeStackAllAccepted({ id: 'oj_stack' as ObjectId, name: 'tmp', items, createdBy: { name: 'cli' }, createdAt: Math.floor(Date.now()/1000) }, map, snaps); ctx.print(res); return true; }
  if (sub === 'order') { const items = parseItems(ctx.getFlag); const fileByProposal = new Map<ObjectId, { head: Record<string,string> }>(); for (const id of items) { const files = await readProposalFiles(paths, id); if (files) fileByProposal.set(id, { head: files.head }); } const objs = await listObjectsByType<Proposal>(paths, 'proposal'); const map = new Map<ObjectId, Proposal>(objs.map(o=>[o.id, o.payload] as const)); const input = items.map(id=>map.get(id)!).filter(Boolean); const { orderProposalsByImports } = await import('../../stack'); const ordered = orderProposalsByImports(input, fileByProposal); ctx.print({ order: ordered.map(p=>p.id) }); return true; }
  if (sub === 'list') { const objs = await listObjectsByType<Stack>(paths, 'stack'); ctx.print(objs.map(o=>o.payload)); return true; }
  if (sub === 'show') { const id = ctx.getFlag('id'); if (!id) { console.error('--id required'); ctx.setExit(2); return true; } const objs = await listObjectsByType<Stack>(paths, 'stack'); const found = objs.find(o=>o.id===id || o.payload.id===id); ctx.print(found?.payload ?? null); return true; }
  if (sub === 'merge') { const items = parseItems(ctx.getFlag); const snaps = new Map<ObjectId, { base: Record<string,string>; head: Record<string,string> }>(); for (const id of items) { const files = await readProposalFiles(paths, id); if (files) snaps.set(id, files); } const objs = await listObjectsByType<Proposal>(paths, 'proposal'); const map = new Map<ObjectId, Proposal>(objs.map(o=>[o.id, o.payload] as const)); const { canMergeStackAllAccepted, orderProposalsForNonBreakingMerge } = await import('../../stack'); const order = orderProposalsForNonBreakingMerge(items.map(id=>map.get(id)!).filter(Boolean)); const res = canMergeStackAllAccepted({ id: 'oj_stack' as ObjectId, name: 'tmp', items: order.map(p=>p.id), createdBy: { name: 'cli' }, createdAt: Math.floor(Date.now()/1000) }, map, snaps); ctx.print(res); return true; }
  return true;
}
