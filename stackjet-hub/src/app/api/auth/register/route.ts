import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { registerUser, createSession, setSessionCookie } from '@/lib/auth';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { email, username, name, password } = body;
  try { console.log('register_request', { email, username, name: !!name, pwLen: typeof password === 'string' ? password.length : null }); } catch {}
  if (!email || !username || !password) {
    return NextResponse.json({ ok: false, error: 'missing fields' }, { status: 400 });
  }
  try {
    const userId = registerUser(String(email), String(username), name ? String(name) : null, String(password));
    const sid = createSession(userId);
    const res = NextResponse.json({ ok: true, userId });
    // Attach session cookie directly to response to avoid any runtime coupling
    res.cookies.set('sj_session', sid, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false,
      maxAge: 30 * 24 * 60 * 60,
    });
    return res;
  } catch (e: any) {
  console.error('register_error', e);
    const msg = String(e?.message || e);
    const conflict = /UNIQUE/i.test(msg);
    return NextResponse.json({ ok: false, error: conflict ? 'email_or_username_taken' : 'register_failed', detail: msg }, { status: conflict ? 409 : 500 });
  }
}
