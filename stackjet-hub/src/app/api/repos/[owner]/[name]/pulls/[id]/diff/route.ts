import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canReadRepo, getPullRequest } from '@/lib/store';
import { runStackJet, ensureRepoWorkspace, ensureRepoInitialized } from '@/app/api/stackjet/_utils';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function GET(_: NextRequest, { params }: { params: { owner: string; name: string; id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canReadRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const prId = parseInt(params.id, 10);
  const pr = getPullRequest(repo.id, prId);
  if (!pr) return NextResponse.json({ ok: false, error: 'pr_not_found' }, { status: 404 });
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  try { await runStackJet(['remote','pull'], { cwd }); } catch {}
  const diff: any = await runStackJet(['diff', '--from', pr.target_branch, '--to', pr.source_branch], { cwd });
  return NextResponse.json({ ok: true, diff });
}
