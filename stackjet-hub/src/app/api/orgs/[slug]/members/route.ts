import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, listOrgMembers, getUserOrgRole, setOrgMemberRole, removeOrgMember } from '@/lib/store';

export async function GET(_: Request, { params }: { params: { slug: string } }) {
  const me = currentUser();
  if (!me) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const org = findOrgBySlug(params.slug);
  if (!org) return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
  const role = getUserOrgRole(me.id, org.id);
  if (!role) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const members = listOrgMembers(org.id);
  return NextResponse.json({ ok: true, members });
}

export async function POST(req: Request, { params }: { params: { slug: string } }) {
  const me = currentUser();
  if (!me) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const org = findOrgBySlug(params.slug);
  if (!org) return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
  const myRole = getUserOrgRole(me.id, org.id);
  if (!(myRole === 'owner' || myRole === 'admin')) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const username = String(body.username || '');
  const role = String(body.role || 'member') as 'owner' | 'admin' | 'member';
  if (!username) return NextResponse.json({ ok: false, error: 'missing_username' }, { status: 400 });
  const target = getUserByUsername(username);
  if (!target) return NextResponse.json({ ok: false, error: 'user_not_found' }, { status: 404 });
  try {
    setOrgMemberRole(org.id, target.id, role);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === 'last_owner') return NextResponse.json({ ok: false, error: 'last_owner' }, { status: 400 });
    return NextResponse.json({ ok: false, error: 'failed', detail: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { slug: string } }) {
  const me = currentUser();
  if (!me) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const org = findOrgBySlug(params.slug);
  if (!org) return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
  const myRole = getUserOrgRole(me.id, org.id);
  if (!(myRole === 'owner' || myRole === 'admin')) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const { searchParams } = new URL(req.url);
  const username = searchParams.get('username') || '';
  if (!username) return NextResponse.json({ ok: false, error: 'missing_username' }, { status: 400 });
  const target = getUserByUsername(username);
  if (!target) return NextResponse.json({ ok: false, error: 'user_not_found' }, { status: 404 });
  try {
    removeOrgMember(org.id, target.id);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === 'last_owner') return NextResponse.json({ ok: false, error: 'last_owner' }, { status: 400 });
    return NextResponse.json({ ok: false, error: 'failed', detail: msg }, { status: 500 });
  }
}
