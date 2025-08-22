import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canReadRepo, canWriteRepo } from '@/lib/store';
import { ensureRepoWorkspace, ensureRepoInitialized, runStackJet } from '@/app/api/stackjet/_utils';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function GET(_: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canReadRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  let branches: string[] = [];
  try {
    const res: any = await runStackJet(['refs'], { cwd });
    // attempt to extract branch names
    if (Array.isArray(res)) {
      branches = res.filter(r => typeof r === 'string').map(r => r.toString());
    } else if (res && Array.isArray(res.refs)) {
      branches = res.refs.filter((r: any) => typeof r === 'string');
    } else if (typeof res === 'string') {
      branches = res.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    }
    branches = branches.map(b => b.replace(/^refs\/heads\//,'')).filter((v,i,a)=> a.indexOf(v)===i);
  } catch {}
  return NextResponse.json({ ok: true, branches });
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(()=>({}));
  const { name, from } = body || {};
  if (!name) return NextResponse.json({ ok: false, error: 'missing_name' }, { status: 400 });
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  try {
    const args = ['branch','create','--name', name];
    if (from) args.push('--from', from);
    await runStackJet(args, { cwd });
  } catch (e:any) {
    return NextResponse.json({ ok: false, error: 'create_failed', message: e.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(()=>({}));
  const { name } = body || {};
  if (!name) return NextResponse.json({ ok: false, error: 'missing_name' }, { status: 400 });
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  try {
    await runStackJet(['branch','delete','--name', name], { cwd });
  } catch (e:any) {
    return NextResponse.json({ ok: false, error: 'delete_failed', message: e.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: { params: { owner: string; name: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(()=>({}));
  const { name } = body || {};
  if (!name) return NextResponse.json({ ok: false, error: 'missing_name' }, { status: 400 });
  const cwd = ensureRepoWorkspace(params.owner, params.name);
  await ensureRepoInitialized(cwd);
  try {
    await runStackJet(['branch','switch','--name', name], { cwd });
  } catch (e:any) {
    return NextResponse.json({ ok: false, error: 'switch_failed', message: e.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
