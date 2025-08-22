import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { loginUser, createSession, setSessionCookie, destroySession, readSessionId, verifyTotp } from '@/lib/auth';
import { hasTotp, verifyAndConsumeRecoveryCode } from '@/lib/store';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { identifier, password, totp_code, recovery_code } = body;
  if (!identifier || !password) {
    return NextResponse.json({ ok: false, error: 'missing fields' }, { status: 400 });
  }
  const user = loginUser(String(identifier), String(password));
  if (!user) return NextResponse.json({ ok: false, error: 'invalid_credentials' }, { status: 401 });
  if (hasTotp(user.id)) {
    const code = String(totp_code || '');
    const rec = String(recovery_code || '');
    if (rec) {
      if (!verifyAndConsumeRecoveryCode(user.id, rec)) return NextResponse.json({ ok: false, error: 'invalid_recovery_code' }, { status: 401 });
    } else {
      if (!code || !user.totp_secret || !verifyTotp(user.totp_secret, code)) return NextResponse.json({ ok: false, error: 'totp_required' }, { status: 401 });
    }
  }
  const sid = createSession(user.id);
  const res = NextResponse.json({ ok: true, user: { id: user.id, username: user.username, email: user.email } });
  res.cookies.set('sj_session', sid, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: false,
    maxAge: 30 * 24 * 60 * 60,
  });
  return res;
}

export async function DELETE() {
  const sid = readSessionId();
  if (sid) destroySession(sid);
  const res = NextResponse.json({ ok: true });
  res.cookies.set('sj_session', '', { path: '/', maxAge: 0 });
  return res;
}
