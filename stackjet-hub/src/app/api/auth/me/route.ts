import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { currentUser } from '@/lib/auth';

export async function GET() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, user: null }, { status: 200 });
  return NextResponse.json({ ok: true, user: { id: user.id, email: user.email, username: user.username, name: user.name, email_verified: !!user.email_verified } });
}
