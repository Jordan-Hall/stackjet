import { repoPaths } from '../../store';
import { detectLocalProviders } from '../../local_providers';
import type { CLIContext } from '../cli_util';

export async function handleMCP(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'mcp') return false;
  const sub = ctx.argv[3]; const root = ctx.getCwd(); const paths = repoPaths(root);
  if (sub === 'providers') { const { readProviders, writeProviders } = await import('../../mcp'); const set = ctx.getFlag('set'); if (set) { const list = JSON.parse(set); await writeProviders(paths, list); } const list = await readProviders(paths); ctx.print(list); return true; }
  if (sub === 'run') { let providerId = ctx.getFlag('provider') ?? 'builtin'; const tool = ctx.getFlag('tool'); const inputJson = ctx.getFlag('input'); if (!tool) { console.error('--tool required'); ctx.setExit(2); return true; } const input = inputJson ? JSON.parse(inputJson) : undefined; if (providerId === 'auto') { const auto = await detectLocalProviders(); providerId = auto[0]?.id || 'builtin'; } const { runToolAndCaptureTrace } = await import('../../mcp'); const res = await runToolAndCaptureTrace(paths, { providerId, tool, input }); ctx.print(res); return true; }
  return true;
}
