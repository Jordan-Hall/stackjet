import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canReadRepo, canWriteRepo, createPullRequest, listPullRequests, PullRequest, triggerPipelinesForEvent } from '@/lib/store';
import { runStackJet } from '@/app/api/stackjet/_utils';
import { ensureRepoWorkspace, ensureRepoInitialized } from '@/app/api/stackjet/_utils';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function GET(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canReadRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const url = new URL(req.url);
  const status = (url.searchParams.get('status') || 'open').toLowerCase();
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSizeRaw = parseInt(url.searchParams.get('pageSize') || '20', 10) || 20;
  const pageSize = Math.min(100, Math.max(1, pageSizeRaw));
  let pulls = listPullRequests(repo.id);
  if (status === 'open' || status === 'merged' || status === 'closed') pulls = pulls.filter(p => p.status === status);
  // status=all returns everything
  const total = pulls.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const slice = total === 0 ? [] : pulls.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);
  return NextResponse.json({ ok: true, pulls: slice, page, pageSize, total, pages });
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const { source_branch, target_branch = 'master', title, description = '' } = body || {};
  if (!source_branch || !title) return NextResponse.json({ ok: false, error: 'missing_fields' }, { status: 400 });

  // compute diff summary by invoking stackjet diff between target and source if possible
  let diff_summary: string | undefined; 
  try {
    const cwd = ensureRepoWorkspace(params.owner, params.name);
    await ensureRepoInitialized(cwd);
    // Pull latest for safety: ignore errors
    try { await runStackJet(['remote','pull'], { cwd }); } catch {}
  const diffRes: any = await runStackJet(['diff', '--from', target_branch, '--to', source_branch], { cwd });
  if (typeof diffRes === 'string') diff_summary = diffRes.slice(0, 20000); else if (diffRes && typeof diffRes.diff === 'string') diff_summary = diffRes.diff.slice(0, 20000);
  } catch {}

  const pr = createPullRequest(repo.id, user.id, source_branch, target_branch, title, description, diff_summary);
  // trigger pipelines for pull_request event (creation)
  try { triggerPipelinesForEvent(repo.id, 'pull_request', ensureRepoWorkspace(params.owner, params.name)); } catch {}
  return NextResponse.json({ ok: true, pr });
}
