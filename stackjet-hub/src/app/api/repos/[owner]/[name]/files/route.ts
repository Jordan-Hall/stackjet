import { NextRequest } from 'next/server';
import { currentUserFromRequest, ensureRepoWorkspace, resolveRepoByOwnerSlug, ensureRepoInitialized } from '@/app/api/stackjet/_utils';
import { canReadRepo } from '@/lib/store';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

export const runtime = 'nodejs';

function safeResolve(root: string, p: string): string | null {
  const norm = ('/' + p).replace(/\\/g, '/').replace(/\/+/g, '/');
  const rel = norm.replace(/^\/+/, '');
  const full = resolve(root, rel);
  const rootResolved = resolve(root);
  return full.startsWith(rootResolved) ? full : null;
}

export async function GET(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUserFromRequest(req as any);
  const resolved = resolveRepoByOwnerSlug(params.owner, params.name);
  if (!resolved) return Response.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canReadRepo(user?.id ?? null, resolved.repo)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const url = new URL(req.url);
  const p = (url.searchParams.get('path') || '/').toString();
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  const full = safeResolve(cwd, p);
  if (!full) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
  let list: { name: string; type: 'blob'|'tree'; path: string }[] = [];
  try {
    const items = readdirSync(full, { withFileTypes: true });
    for (const it of items) {
      if (it.name === '.stackjet') continue;
      const type = it.isDirectory() ? 'tree' : 'blob';
      list.push({ name: it.name, type, path: (p.replace(/\/+$/,'') === '' ? '' : p.replace(/\/+$/,'')) + '/' + it.name });
    }
    // sort: dirs first then files alpha
    list.sort((a,b)=> a.type === b.type ? a.name.localeCompare(b.name) : (a.type === 'tree' ? -1 : 1));
  } catch {
    // If not a directory but a file, return that entry
    try {
      const st = statSync(full);
      if (st.isFile()) {
        const parts = p.split('/').filter(Boolean);
        const name = parts[parts.length-1] || '';
        list = [{ name, type: 'blob', path: p }];
      }
    } catch {}
  }
  return Response.json({ ok: true, entries: list });
}
