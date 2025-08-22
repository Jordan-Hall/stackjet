import { repoPaths } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleBranch(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'branch') return false;
  const sub = ctx.argv[3]; const name = ctx.getFlag('name'); const from = ctx.getFlag('from'); const root = ctx.getCwd(); const paths = repoPaths(root);
  if (sub === 'create') { const { createBranch } = await import('../../repo'); if (!name) { console.error('--name required'); ctx.setExit(2); return true; } const refs = await createBranch(paths, name, from as any); ctx.print(refs); return true; }
  if (sub === 'switch') { const { switchBranch } = await import('../../repo'); if (!name) { console.error('--name required'); ctx.setExit(2); return true; } const refs = await switchBranch(paths, name); ctx.print(refs); return true; }
  if (sub === 'delete') { const { deleteBranch } = await import('../../repo'); if (!name) { console.error('--name required'); ctx.setExit(2); return true; } try { const refs = await deleteBranch(paths, name); ctx.print(refs); } catch (e:any) { console.error(e.message || String(e)); ctx.setExit(1); } return true; }
  return true;
}
