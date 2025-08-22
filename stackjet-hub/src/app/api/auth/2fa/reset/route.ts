import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { currentUser } from '@/lib/auth';
import { verifyAndConsumeRecoveryCode, disableTotp } from '@/lib/store';

export async function POST(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const code = String(body.code || '');
  if (!verifyAndConsumeRecoveryCode(user.id, code)) return NextResponse.json({ ok: false, error: 'invalid_recovery_code' }, { status: 400 });
  disableTotp(user.id);
  return NextResponse.json({ ok: true });
}
