import { repoPaths, readRefs } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleRefs(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'refs') return false;
  const root = ctx.getCwd(); const refs = await readRefs(repoPaths(root)); ctx.print(refs); return true;
}
