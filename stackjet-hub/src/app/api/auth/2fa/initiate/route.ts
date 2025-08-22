import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { currentUser, generateTotpSecret } from '@/lib/auth';
import { setTotpPending, getTotpPending } from '@/lib/store';

export async function POST() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const existing = getTotpPending(user.id);
  const secret = existing?.secret ?? generateTotpSecret();
  setTotpPending(user.id, secret);
  const otpauth = `otpauth://totp/StackJet:${encodeURIComponent(user.email)}?secret=${secret}&issuer=${encodeURIComponent('StackJet')}`;
  return NextResponse.json({ ok: true, secret, otpauth });
}
