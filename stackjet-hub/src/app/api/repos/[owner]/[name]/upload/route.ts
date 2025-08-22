import { NextRequest } from 'next/server';
import { currentUserFromRequest, ensureRepoWorkspace, ensureRepoInitialized, resolveRepoByOwnerSlug, runStackJet } from '@/app/api/stackjet/_utils';
import { canWriteRepo } from '@/lib/store';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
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
  const contentType = req.headers.get('content-type') || '';
  if (contentType.startsWith('multipart/form-data')) {
    // Note: Next.js Node runtime doesn't provide a built-in multipart parser; rely on FormData
    const form = await req.formData();
    const file = form.get('file');
    const path = String(form.get('path') || '');
    if (!file || !(file as any).arrayBuffer) return Response.json({ ok: false, error: 'missing_file' }, { status: 400 });
    if (!path) return Response.json({ ok: false, error: 'missing_path' }, { status: 400 });
    const ab = await (file as any).arrayBuffer();
    const bytes = new Uint8Array(ab);
    const norm = normalizePath(path);
    const cwd = ensureRepoWorkspace(params.owner, params.name);
    await ensureRepoInitialized(cwd);
    const full = resolve(cwd, norm);
    const cwdResolved = resolve(cwd);
    if (!full.startsWith(cwdResolved)) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
    const parent = full.replace(/[\\/][^\\/]+$/, '');
    if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
  writeFileSync(full, bytes);
  const snap = await runStackJet(["snapshot"], { cwd });
  if ((snap as any)?.ok === false) return Response.json({ ok: false, error: 'snapshot_failed', detail: (snap as any)?.error || null }, { status: 500 });
  const cm = await runStackJet(["commit", "--tree", String((snap as any)?.tree ?? ''), "--message", `Upload ${path}`], { cwd });
  if ((cm as any)?.ok === false) return Response.json({ ok: false, error: 'commit_failed', detail: (cm as any)?.error || null }, { status: 500 });
  return Response.json({ ok: true, commit: (cm as any)?.id ?? null });
  }
  // JSON body: { path, contentBase64 }
  const body = await req.json().catch(() => ({}));
  const path = String(body.path || '');
  const contentBase64 = String(body.contentBase64 || '');
  if (!path || !contentBase64) return Response.json({ ok: false, error: 'missing_path_or_content' }, { status: 400 });
  const buf = Buffer.from(contentBase64, 'base64');
  const norm = normalizePath(path);
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  const full = resolve(cwd, norm);
  const cwdResolved = resolve(cwd);
  if (!full.startsWith(cwdResolved)) return Response.json({ ok: false, error: 'invalid_path' }, { status: 400 });
  const parent = full.replace(/[\\/][^\\/]+$/, '');
  if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
  writeFileSync(full, new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  const snap = await runStackJet(["snapshot"], { cwd });
  if ((snap as any)?.ok === false) return Response.json({ ok: false, error: 'snapshot_failed', detail: (snap as any)?.error || null }, { status: 500 });
  const cm = await runStackJet(["commit", "--tree", String((snap as any)?.tree ?? ''), "--message", `Upload ${path}`], { cwd });
  if ((cm as any)?.ok === false) return Response.json({ ok: false, error: 'commit_failed', detail: (cm as any)?.error || null }, { status: 500 });
  return Response.json({ ok: true, commit: (cm as any)?.id ?? null });
}
