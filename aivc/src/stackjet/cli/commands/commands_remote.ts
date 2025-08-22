import { repoPaths } from '../../store';
import { runHooks } from '../../hooks';
import type { CLIContext } from '../cli_util';

export async function handleRemote(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'remote') return false;
  const sub = ctx.argv[3]; const root = ctx.getCwd(); const paths = repoPaths(root); const originId = ctx.getFlag('origin');
  if (sub === 'push') { const { pushToOrigin } = await import('../../repo'); await runHooks(paths, 'pre-push'); const res = await pushToOrigin(paths, originId); await runHooks(paths, 'post-push'); ctx.print(res); return true; }
  if (sub === 'pull') { const { pullFromOrigin } = await import('../../repo'); await runHooks(paths, 'pre-pull'); const res = await pullFromOrigin(paths, originId); await runHooks(paths, 'post-pull'); ctx.print(res); return true; }
  if (sub === 'list') { const { readOrigins, readConfig } = await import('../../auth'); const list = await readOrigins(paths); const cfg = await readConfig(paths); ctx.print({ origins: list, active: cfg.activeOriginId }); return true; }
  ctx.print({ error: 'unknown_remote_subcommand', usage: 'remote <push|pull|list> [--origin <id>]' }); ctx.setExit(2); return true;
}
