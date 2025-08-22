import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canWriteRepo, getPipeline, listPipelineRuns, getPipelineRun, createPipelineRun, triggerPipelinesForEvent } from '@/lib/store';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const { getUserByUsername } = require('@/lib/store');
  const { findOrgBySlug } = require('@/lib/store');
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function GET(req: NextRequest, { params }: { params: { owner: string; name: string; id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const pipeline = getPipeline(repo.id, parseInt(params.id, 10));
  if (!pipeline) return NextResponse.json({ ok: false, error: 'pipeline_not_found' }, { status: 404 });
  return NextResponse.json({ ok: true, runs: listPipelineRuns(repo.id, pipeline.id) });
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string; id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const pipeline = getPipeline(repo.id, parseInt(params.id, 10));
  if (!pipeline) return NextResponse.json({ ok: false, error: 'pipeline_not_found' }, { status: 404 });
  const body = await req.json().catch(()=>({}));
  const commit = body.commit || null;
  // Manual trigger run uses current pipeline config
  const steps = Array.isArray(pipeline.config?.steps) ? pipeline.config.steps.map((s:any,i:number)=>({ name: s.name || `step-${i+1}`, command: s.run || s.command || '' })).filter((s:any)=>s.command) : [];
  const run = createPipelineRun(pipeline.id, repo.id, 'manual', steps, commit);
  return NextResponse.json({ ok: true, run });
}
