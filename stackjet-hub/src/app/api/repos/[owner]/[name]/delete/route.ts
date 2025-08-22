import { NextRequest } from 'next/server';
import { currentUserFromRequest, ensureRepoWorkspace, ensureRepoInitialized, resolveRepoByOwnerSlug, runStackJet } from '@/app/api/stackjet/_utils';
import { canWriteRepo } from '@/lib/store';
import { rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

export const runtime = 'nodejs';

function normalizePath(p: string) {
  return ('/' + p).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUserFromRequest(req as any);
  const resolved = resolveRepoByOwnerSlug(params.owner, params.name);
  if (!resolved) return Response.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user?.id ?? null, resolved.repo)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({} as any));
  let path = String(body.path || '');
  const message = String(body.message || `Delete ${path}`);
  if (!path) return Response.json({ ok: false, error: 'missing_path' }, { status: 400 });
  path = normalizePath(path);
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  const full = resolve(cwd, path);
  const cwdResolved = resolve(cwd);
  if (!full.startsWith(cwdResolved)) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
  // protect repo internals
  if (full.includes(resolve(cwd, '.stackjet'))) return Response.json({ ok: false, error: 'forbidden_path' }, { status: 400 });
  const st = statSync(full);
  rmSync(full, { recursive: st.isDirectory(), force: true });
  const snap = await runStackJet(["snapshot"], { cwd });
  if ((snap as any)?.ok === false) return Response.json({ ok: false, error: 'snapshot_failed', detail: (snap as any)?.error || null }, { status: 500 });
  const cm = await runStackJet(["commit", "--tree", String((snap as any)?.tree ?? ''), "--message", message], { cwd });
  if ((cm as any)?.ok === false) return Response.json({ ok: false, error: 'commit_failed', detail: (cm as any)?.error || null }, { status: 500 });
  return Response.json({ ok: true, commit: (cm as any)?.id ?? null });
}
