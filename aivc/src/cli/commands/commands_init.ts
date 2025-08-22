import { initRepo } from '../../repo';
import type { CLIContext } from '../cli_util';
import { Branding } from '../../types';

export async function handleInit(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'init') return false;
  const root = ctx.getCwd(); const repo = await initRepo(root); if (ctx.jsonMode) ctx.print({ ok: true, root: repo.paths.root }); else console.log(`Initialized ${Branding.product} at ${repo.paths.root}`); return true;
}
