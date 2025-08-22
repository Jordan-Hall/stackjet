import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { currentUser, generateRecoveryCodes } from '@/lib/auth';
import { replaceRecoveryCodes, hasTotp } from '@/lib/store';

export async function POST() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  if (!hasTotp(user.id)) return NextResponse.json({ ok: false, error: 'totp_not_enabled' }, { status: 400 });
  const codes = generateRecoveryCodes();
  replaceRecoveryCodes(user.id, codes);
  return NextResponse.json({ ok: true, codes });
}
