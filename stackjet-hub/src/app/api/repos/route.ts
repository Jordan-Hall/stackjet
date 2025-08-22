import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { createRepo, findOrgBySlug, listReposForUser } from '@/lib/store';

export const runtime = 'nodejs';

export async function GET() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const repos = listReposForUser(user.id);
  return NextResponse.json({ ok: true, repos });
}

export async function POST(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const owner = String(body.owner || user.username);
  const name = String(body.name || '');
  const visibility = (body.visibility || 'private') as 'public' | 'private' | 'internal';
  if (!name) return NextResponse.json({ ok: false, error: 'missing_name' }, { status: 400 });
  let owner_type: 'user' | 'org' = 'user';
  let owner_id = user.id;
  if (owner !== user.username) {
    const org = findOrgBySlug(owner);
    if (!org) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
    owner_type = 'org';
    owner_id = org.id;
  }
  try {
    const id = createRepo(owner_type, owner_id, name, visibility);
    return NextResponse.json({ ok: true, id });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'create_failed' }, { status: 400 });
  }
}
