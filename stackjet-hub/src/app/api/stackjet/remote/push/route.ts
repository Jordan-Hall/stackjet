import { NextRequest } from "next/server";
import { runStackJet, currentUserFromRequest, ensureRepoWorkspace, ensureRepoInitialized } from "../../_utils";
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canWriteRepo, canPushToBranch, triggerPipelinesForEvent } from "@/lib/store";

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const owner = url.searchParams.get('owner');
  const name = url.searchParams.get('name');
  const branch = url.searchParams.get('branch') || 'master';
  if (!owner || !name) return Response.json({ ok: false, error: 'missing_owner_or_name' }, { status: 400 });
  const u = getUserByUsername(owner) || findOrgBySlug(owner);
  if (!u) return Response.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const owner_type = 'username' in u ? 'user' : 'org';
  const owner_id = (u as any).id;
  const repo = findRepoByOwnerAndName(owner_type as any, owner_id, name);
  if (!repo) return Response.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  const user = currentUserFromRequest(req as any);
  if (!canWriteRepo(user?.id ?? null, repo)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  if (!canPushToBranch(user?.id ?? null, repo, branch)) return Response.json({ ok: false, error: 'branch_protected' }, { status: 403 });
  const cwd = ensureRepoWorkspace(owner, name);
  await ensureRepoInitialized(cwd);
  const res = await runStackJet(["remote", "push"], { cwd });
  try {
    // Attempt to extract a commit id from push result if present (heuristic)
    const commit = typeof res === 'object' && res && 'head' in res ? (res as any).head : undefined;
    triggerPipelinesForEvent(repo.id, 'push', cwd, commit);
  } catch {}
  return Response.json(res);
}
