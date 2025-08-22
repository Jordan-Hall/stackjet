import { NextRequest } from 'next/server';
import { currentUserFromRequest, ensureRepoWorkspace, resolveRepoByOwnerSlug, ensureRepoInitialized, runStackJet } from '@/app/api/stackjet/_utils';
import { canReadRepo, canWriteRepo } from '@/lib/store';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUserFromRequest(req as any);
  const resolved = resolveRepoByOwnerSlug(params.owner, params.name);
  if (!resolved) return Response.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canReadRepo(user?.id ?? null, resolved.repo)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const url = new URL(req.url);
  const p = (url.searchParams.get('path') || '/').toString();
  const norm = ('/' + p).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  try {
    const full = resolve(cwd, norm);
    if (!full.startsWith(resolve(cwd))) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
    const buf = readFileSync(full);
    // assume text for now
    return Response.json({ ok: true, path: '/' + norm, encoding: 'utf8', content: buf.toString('utf8') });
  } catch {
    return Response.json({ ok: false, error: 'not_found' }, { status: 404 });
  }
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUserFromRequest(req as any);
  const resolved = resolveRepoByOwnerSlug(params.owner, params.name);
  if (!resolved) return Response.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user?.id ?? null, resolved.repo)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const p = (body.path || '/').toString();
  const content = (body.content || '').toString();
  const message = (body.message || `Update ${p}`).toString();
  const norm = ('/' + p).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  const full = resolve(cwd, norm);
  if (!full.startsWith(resolve(cwd))) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
  // ensure parent dir exists
  const parent = full.replace(/[\\/][^\\/]+$/, '');
  if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
  writeFileSync(full, content, 'utf8');
  // snapshot to record current working tree and create a commit
  const snap = await runStackJet(["snapshot"], { cwd });
  if ((snap as any)?.ok === false) {
    return Response.json({ ok: false, error: 'snapshot_failed', detail: (snap as any)?.error || null }, { status: 500 });
  }
  // create a commit with message
  const cm = await runStackJet(["commit", "--tree", String((snap as any)?.tree ?? ''), "--message", message], { cwd });
  if ((cm as any)?.ok === false) {
    return Response.json({ ok: false, error: 'commit_failed', detail: (cm as any)?.error || null }, { status: 500 });
  }
  return Response.json({ ok: true, commit: (cm as any)?.id ?? null });
}
