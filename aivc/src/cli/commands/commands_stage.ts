import type { CLIContext } from '../cli_util';
import { addToStage, removeFromStage, readStage, clearStage } from '../../stage';

export async function handleStage(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'stage') return false;
  const root = ctx.getCwd();
  const sub = ctx.argv[1];
  if (!sub || sub === 'list') {
    const s = await readStage(root);
    ctx.print({ ok: true, staged: s.paths });
    return true;
  }
  if (sub === 'add') {
    const paths = ctx.argv.slice(2).filter(Boolean);
    if (!paths.length) { ctx.print({ error: 'paths_required' }); ctx.setExit(2); return true; }
    const next = await addToStage(root, paths);
    ctx.print({ ok: true, staged: next.paths });
    return true;
  }
  if (sub === 'reset' || sub === 'remove') {
    const paths = ctx.argv.slice(2).filter(Boolean);
    if (!paths.length) { ctx.print({ error: 'paths_required' }); ctx.setExit(2); return true; }
    const next = await removeFromStage(root, paths);
    ctx.print({ ok: true, staged: next.paths });
    return true;
  }
  if (sub === 'clear') {
    await clearStage(root); ctx.print({ ok: true, staged: [] }); return true;
  }
  ctx.print({ error: 'unknown_subcommand', hint: 'stage [list]|add <paths...>|reset <paths...>|clear' });
  ctx.setExit(2);
  return true;
}
