import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { listUserOrgs, createOrg } from '@/lib/store';

export async function GET() {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const rows = listUserOrgs(user.id);
  return NextResponse.json({ ok: true, orgs: rows });
}

function slugify(input: string) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

export async function POST(req: Request) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  let { slug, name } = body as { slug?: string; name?: string };
  name = name?.toString().trim();
  if (!name) return NextResponse.json({ ok: false, error: 'missing_name' }, { status: 400 });
  slug = slug?.toString().trim() || slugify(name);
  try {
  const orgId = createOrg(String(slug), String(name), user.id);
  return NextResponse.json({ ok: true, orgId });
  } catch (e: any) {
    const msg = String(e?.message || e);
    const conflict = /UNIQUE/i.test(msg);
    return NextResponse.json({ ok: false, error: conflict ? 'slug_taken' : 'create_failed', detail: msg }, { status: conflict ? 409 : 500 });
  }
}
