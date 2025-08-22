import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { sha256Hex } from '@/lib/store';
import { listSshKeys, insertSshKey, deleteSshKey } from '@/lib/store';

function computeFingerprint(pub: string) {
  // SSH-RSA AAAAB3... comment -> fingerprint sha256 of base64 body
  const parts = pub.trim().split(/\s+/);
  if (parts.length < 2) return null;
  try {
    const body = parts[1];
    return 'SHA256:' + Buffer.from(sha256Hex(Buffer.from(body, 'base64').toString('binary')), 'hex').toString('base64').replace(/=+$/, '');
  } catch {
    return null;
  }
}

export async function GET() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const rows = listSshKeys(user.id).map(({ id, name, fingerprint, created_at }) => ({ id, name, fingerprint, created_at }));
  return NextResponse.json({ ok: true, keys: rows });
}

export async function POST(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  // support both {title, key} from UI and {name, publicKey}
  const name = String(body.name || body.title || '');
  const publicKey = String(body.publicKey || body.key || '');
    if (!name || !publicKey) return NextResponse.json({ ok: false, error: 'missing fields' }, { status: 400 });
  const fp = computeFingerprint(String(publicKey));
  if (!fp) return NextResponse.json({ ok: false, error: 'invalid_public_key' }, { status: 400 });
  try {
    insertSshKey(user.id, String(name), String(publicKey), fp);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = String(e?.message || e);
    const conflict = /UNIQUE/i.test(msg);
    return NextResponse.json({ ok: false, error: conflict ? 'duplicate_key' : 'insert_failed', detail: msg }, { status: conflict ? 409 : 500 });
  }
}

export async function DELETE(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const idStr = searchParams.get('id');
  const id = idStr ? Number(idStr) : NaN;
  if (!idStr || Number.isNaN(id)) return NextResponse.json({ ok: false, error: 'missing id' }, { status: 400 });
  deleteSshKey(user.id, id);
  return NextResponse.json({ ok: true });
}
