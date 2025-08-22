import { repoPaths } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleMerge(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'merge') return false;
  const mode = ctx.argv[3]; const target = ctx.getFlag('target'); const root = ctx.getCwd(); const paths = repoPaths(root);
  if (mode === 'ff') { if (!target) { return true; } const { mergeFastForward } = await import('../../repo'); const res = await mergeFastForward(paths, target as any); ctx.print(res); return true; }
  if (mode === 'auto') { if (!target) { return true; } const { mergeAuto } = await import('../../repo'); const res = await mergeAuto(paths, target as any, { name: 'cli' }); ctx.print(res); return true; }
  return true;
}
