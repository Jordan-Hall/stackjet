import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { disableTotp } from '@/lib/store';

export async function POST() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  disableTotp(user.id);
  return NextResponse.json({ ok: true });
}
