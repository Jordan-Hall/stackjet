import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, listCollaborators, upsertCollaborator, getUserRepoRole } from '@/lib/store';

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
  const collabs = listCollaborators(repo.id);
  return NextResponse.json({ ok: true, collaborators: collabs });
}

export async function POST(req: Request, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const target = String(body.username || '');
  const role = String(body.role || 'read') as 'admin'|'write'|'read';
  if (!target) return NextResponse.json({ ok: false, error: 'missing_username' }, { status: 400 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  const callerRole = getUserRepoRole(user.id, repo);
  if (!(callerRole === 'owner' || callerRole === 'admin')) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const targetUser = getUserByUsername(target);
  if (!targetUser) return NextResponse.json({ ok: false, error: 'user_not_found' }, { status: 404 });
  upsertCollaborator(repo.id, targetUser.id, role);
  return NextResponse.json({ ok: true });
}
