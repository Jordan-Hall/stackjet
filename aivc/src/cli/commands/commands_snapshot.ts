import { repoPaths, snapshotWorkingTree, readRefs, writeRefs } from '../../store';
import { runHooks } from '../../hooks';
import type { CLIContext } from '../cli_util';

export async function handleSnapshot(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'snapshot') return false;
  const root = ctx.getCwd(); const paths = repoPaths(root); await runHooks(paths, 'pre-snapshot'); const tree = await snapshotWorkingTree(paths); const refs = await readRefs(paths); (refs as any).head = tree.id; await writeRefs(paths, refs); await runHooks(paths, 'post-snapshot'); ctx.print({ tree: tree.id }); return true;
}
