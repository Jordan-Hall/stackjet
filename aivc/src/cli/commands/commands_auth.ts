import { repoPaths } from '../../store';
import type { CLIContext } from '../cli_util';

export async function handleAuth(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'auth') return false;
  const sub = ctx.argv[3]; const root = ctx.getCwd(); const paths = repoPaths(root);
  if (sub === 'login') { const originId = ctx.getFlag('origin'); const user = ctx.getFlag('user'); const token = ctx.getFlag('token'); if (!originId || !token) { ctx.print({ error: '--origin and --token required' }); ctx.setExit(2); return true; } const { readOrigins, readCredentials, writeCredentials } = await import('../../auth'); const origins = await readOrigins(paths); if (!origins.some(o=>o.id===originId)) { ctx.print({ error: 'origin not found' }); ctx.setExit(2); return true; } const creds = await readCredentials(paths); const idx = creds.findIndex(c=>c.originId===originId); const entry:any={ originId, token }; const effectiveUser = user ?? creds[idx]?.user; if (typeof effectiveUser==='string') entry.user=effectiveUser; if (idx>=0) creds[idx]=entry; else creds.push(entry); await writeCredentials(paths, creds); ctx.print({ ok: true }); return true; }
  if (sub === 'logout') { const originId = ctx.getFlag('origin'); if (!originId) { ctx.print({ error: '--origin required' }); ctx.setExit(2); return true; } const { readCredentials, writeCredentials } = await import('../../auth'); const creds = await readCredentials(paths); const out = creds.filter(c=>c.originId!==originId); await writeCredentials(paths, out); ctx.print({ ok: true }); return true; }
  if (sub === 'whoami') { const { readConfig, readOrigins, readCredentials } = await import('../../auth'); const cfg = await readConfig(paths); const origins = await readOrigins(paths); const creds = await readCredentials(paths); const active = (cfg as any).activeOriginId ? origins.find(o=>o.id===(cfg as any).activeOriginId) : undefined; const cred = active ? creds.find(c=>c.originId===active.id) : undefined; const masked = cred?.token ? cred.token.slice(0,4) + '…' + cred.token.slice(-4) : undefined; ctx.print({ activeOrigin: active, user: cred?.user, token: masked }); return true; }
  return true;
}
