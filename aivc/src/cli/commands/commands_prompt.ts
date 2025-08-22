import { detectLocalProviders } from '../../local_providers';
import type { CLIContext } from '../cli_util';

export async function handlePrompt(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'prompt') return false;
  const sub = ctx.argv[3]; if (sub === 'detect') { const list = await detectLocalProviders(); ctx.print({ providers: list }); return true; }
  return true;
}
