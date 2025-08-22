import { NextRequest } from 'next/server';
import { currentUserFromRequest, ensureRepoWorkspace, ensureRepoInitialized, resolveRepoByOwnerSlug, runStackJet } from '@/app/api/stackjet/_utils';
import { canWriteRepo } from '@/lib/store';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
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
  let from = String(body.from || '');
  let to = String(body.to || '');
  const message = String(body.message || `Rename ${from} to ${to}`);
  if (!from || !to) return Response.json({ ok: false, error: 'missing_from_or_to' }, { status: 400 });
  from = normalizePath(from);
  to = normalizePath(to);
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  const fullFrom = resolve(cwd, from);
  const fullTo = resolve(cwd, to);
  const cwdResolved = resolve(cwd);
  if (!fullFrom.startsWith(cwdResolved) || !fullTo.startsWith(cwdResolved)) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
  // ensure parent of destination exists
  const parent = fullTo.replace(/[\\/][^\\/]+$/, '');
  if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
  renameSync(fullFrom, fullTo);
  const snap = await runStackJet(["snapshot"], { cwd });
  if ((snap as any)?.ok === false) return Response.json({ ok: false, error: 'snapshot_failed', detail: (snap as any)?.error || null }, { status: 500 });
  const cm = await runStackJet(["commit", "--tree", String((snap as any)?.tree ?? ''), "--message", message], { cwd });
  if ((cm as any)?.ok === false) return Response.json({ ok: false, error: 'commit_failed', detail: (cm as any)?.error || null }, { status: 500 });
  return Response.json({ ok: true, commit: (cm as any)?.id ?? null });
}
