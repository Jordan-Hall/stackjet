import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canWriteRepo, getPipeline, getPipelineRun, updatePipelineRun } from '@/lib/store';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

// NOTE: Current executor does not maintain process handles for mid-flight cancellation; this endpoint marks run failed for now.
export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string; id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const pipeline = getPipeline(repo.id, parseInt(params.id,10));
  if (!pipeline) return NextResponse.json({ ok: false, error: 'pipeline_not_found' }, { status: 404 });
  const url = new URL(req.url);
  const runIdStr = url.searchParams.get('run');
  if (!runIdStr) return NextResponse.json({ ok: false, error: 'missing_run' }, { status: 400 });
  const run = getPipelineRun(repo.id, pipeline.id, parseInt(runIdStr,10));
  if (!run) return NextResponse.json({ ok: false, error: 'run_not_found' }, { status: 404 });
  if (run.status === 'queued' || run.status === 'running') {
    run.status = 'failed';
    run.finished_at = new Date().toISOString();
    for (const s of run.steps) {
      if (s.status === 'queued' || s.status === 'running') {
        s.status = 'failed';
        s.finished_at = run.finished_at;
        s.output = (s.output || '') + '\n[CANCELED]';
      }
    }
    updatePipelineRun(run);
  }
  return NextResponse.json({ ok: true, run });
}
