import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canReadRepo, canWriteRepo, getPullRequest, mergePullRequest, closePullRequest, triggerPipelinesForEvent } from '@/lib/store';
import { runStackJet, ensureRepoWorkspace, ensureRepoInitialized } from '@/app/api/stackjet/_utils';

export const runtime = 'nodejs';

function resolveOwner(owner: string): { owner_type: 'user'|'org', owner_id: number } | null {
  const u = getUserByUsername(owner);
  if (u) return { owner_type: 'user', owner_id: u.id };
  const o = findOrgBySlug(owner);
  if (o) return { owner_type: 'org', owner_id: o.id };
  return null;
}

export async function GET(_: NextRequest, { params }: { params: { owner: string; name: string; id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canReadRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const prId = parseInt(params.id, 10);
  const pr = getPullRequest(repo.id, prId);
  if (!pr) return NextResponse.json({ ok: false, error: 'pr_not_found' }, { status: 404 });
  return NextResponse.json({ ok: true, pr });
}

export async function POST(req: NextRequest, { params }: { params: { owner: string; name: string; id: string } }) {
  const user = currentUser();
  if (!user) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const ownerRes = resolveOwner(params.owner);
  if (!ownerRes) return NextResponse.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const repo = findRepoByOwnerAndName(ownerRes.owner_type, ownerRes.owner_id, params.name);
  if (!repo) return NextResponse.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  if (!canWriteRepo(user.id, repo)) return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const prId = parseInt(params.id, 10);
  const body = await req.json().catch(() => ({}));
  const action = body.action as string;
  try {
    if (action === 'merge') {
      // Attempt an actual merge using CLI; we treat source_branch merged into target_branch (checkout target first)
      const pr = getPullRequest(repo.id, prId);
      if (!pr) return NextResponse.json({ ok: false, error: 'pr_not_found' }, { status: 404 });
      if (pr.status !== 'open') return NextResponse.json({ ok: false, error: 'pr_not_open' }, { status: 400 });
      const cwd = ensureRepoWorkspace(params.owner, params.name);
      await ensureRepoInitialized(cwd);
      // Pull latest refs; ignore failures
      try { await runStackJet(['remote','pull'], { cwd }); } catch {}
      // Switch to target branch if exists; create if missing
      try { await runStackJet(['branch','switch','--name', pr.target_branch], { cwd }); } catch {
        try { await runStackJet(['branch','create','--name', pr.target_branch], { cwd }); } catch {}
        try { await runStackJet(['branch','switch','--name', pr.target_branch], { cwd }); } catch {}
      }
      // Fetch current refs to identify source head commit id (snapshot by branch refs)
      let refs: any = await runStackJet(['refs'], { cwd });
      let sourceCommit: string | undefined = refs?.branches?.[pr.source_branch];
      if (!sourceCommit) {
        // Try creating source branch reference by switching
        try { await runStackJet(['branch','switch','--name', pr.source_branch], { cwd }); refs = await runStackJet(['refs'], { cwd }); sourceCommit = refs?.branches?.[pr.source_branch]; } catch {}
        // Switch back to target
        try { await runStackJet(['branch','switch','--name', pr.target_branch], { cwd }); } catch {}
      }
      if (!sourceCommit) return NextResponse.json({ ok: false, error: 'source_branch_not_found' }, { status: 400 });
      const targetCommit: string | undefined = refs?.branches?.[pr.target_branch] || refs?.headCommit;
      if (!targetCommit) return NextResponse.json({ ok: false, error: 'target_commit_missing' }, { status: 400 });
      // Attempt merge: current HEAD is target; mergeAuto target=sourceCommit
      const mergeRes: any = await runStackJet(['merge','auto','--target', sourceCommit], { cwd });
      if (mergeRes && mergeRes.conflicts && mergeRes.conflicts.length) {
        const updated = mergePullRequest(repo.id, prId, null, mergeRes.conflicts as string[]);
        return NextResponse.json({ ok: true, pr: updated, merge: mergeRes });
      }
      // On success, record merge commit id if available
      const mergeCommit = mergeRes?.commit || null;
      const updated = mergePullRequest(repo.id, prId, mergeCommit, null);
      try { triggerPipelinesForEvent(repo.id, 'pull_request.merged', ensureRepoWorkspace(params.owner, params.name), mergeCommit); } catch {}
      return NextResponse.json({ ok: true, pr: updated, merge: mergeRes });
    } else if (action === 'close') {
      const pr = closePullRequest(repo.id, prId);
      try { triggerPipelinesForEvent(repo.id, 'pull_request.closed', ensureRepoWorkspace(params.owner, params.name)); } catch {}
      return NextResponse.json({ ok: true, pr });
    }
    return NextResponse.json({ ok: false, error: 'unknown_action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message || 'error' }, { status: 400 });
  }
}
