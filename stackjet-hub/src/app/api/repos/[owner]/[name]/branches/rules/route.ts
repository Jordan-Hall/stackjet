import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, listBranchRules, addBranchRule, deleteBranchRule, getUserRepoRole } from '@/lib/store';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function GET(_: Request, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  const role = getUserRepoRole(user.id, repo);
  if (role === 'none') return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  return NextResponse.json({ ok: true, rules: listBranchRules(repo.id) });
}

export async function POST(req: Request, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const pattern = String(body.pattern || '');
  const allowed_roles = (body.allowed_roles || ['admin']) as ('owner'|'admin'|'write')[];
  if (!pattern) return NextResponse.json({ ok: false, error: 'missing_pattern' }, { status: 400 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  const role = getUserRepoRole(user.id, repo);
  if (!(role === 'owner' || role === 'admin')) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const id = addBranchRule(repo.id, pattern, allowed_roles);
  return NextResponse.json({ ok: true, id });
}

export async function DELETE(req: Request, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const id = Number(url.searchParams.get('id'));
  if (!id) return NextResponse.json({ ok: false, error: 'missing_id' }, { status: 400 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  const role = getUserRepoRole(user.id, repo);
  if (!(role === 'owner' || role === 'admin')) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  deleteBranchRule(repo.id, id);
  return NextResponse.json({ ok: true });
}
