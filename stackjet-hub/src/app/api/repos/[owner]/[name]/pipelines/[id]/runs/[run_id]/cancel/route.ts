import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findRepoByOwnerAndName, canWriteRepo, getPipeline, getPipelineRun, cancelPipelineRun } from '@/lib/store';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const { getUserByUsername, findOrgBySlug } = require('@/lib/store');
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string; id: string; run_id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const pipeline = getPipeline(repo.id, parseInt(params.id, 10));
  if (!pipeline) return NextResponse.json({ ok: false, error: 'pipeline_not_found' }, { status: 404 });
  const run = getPipelineRun(repo.id, pipeline.id, parseInt(params.run_id, 10));
  if (!run) return NextResponse.json({ ok: false, error: 'run_not_found' }, { status: 404 });
  const canceled = cancelPipelineRun(run.id);
  return NextResponse.json({ ok: true, canceled });
}
