import { NextResponse } from 'next/server';
import { currentUser, createPat } from '@/lib/auth';
import { listPats, deletePat } from '@/lib/store';

export async function GET() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const rows = listPats(user.id);
  return NextResponse.json({ ok: true, tokens: rows });
}

export async function POST(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const { name, scopes, daysValid } = body;
  if (!name) return NextResponse.json({ ok: false, error: 'missing name' }, { status: 400 });
  const { token, prefix } = createPat(user.id, String(name), String(scopes || 'repo read:repo write:repo'), Number(daysValid || 365));
  return NextResponse.json({ ok: true, token, prefix });
}

export async function DELETE(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const idStr = searchParams.get('id');
  const id = idStr ? Number(idStr) : NaN;
  if (!idStr || Number.isNaN(id)) return NextResponse.json({ ok: false, error: 'missing id' }, { status: 400 });
  deletePat(user.id, id);
  return NextResponse.json({ ok: true });
}
