import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { currentUser, verifyTotp, generateRecoveryCodes } from '@/lib/auth';
import { getTotpPending, clearTotpPending, enableTotp } from '@/lib/store';

export async function POST(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const code = String(body.code || '');
  const pending = getTotpPending(user.id);
  if (!pending) return NextResponse.json({ ok: false, error: 'no_pending' }, { status: 400 });
  if (!verifyTotp(pending.secret, code)) return NextResponse.json({ ok: false, error: 'invalid_code' }, { status: 400 });
  const recovery = generateRecoveryCodes();
  enableTotp(user.id, pending.secret, recovery);
  clearTotpPending(user.id);
  return NextResponse.json({ ok: true, recovery });
}
