import { NextRequest } from "next/server";
import { runStackJet, currentUserFromRequest, ensureRepoWorkspace, ensureRepoInitialized } from "../../_utils";
import { findOrgBySlug, getUserByUsername, findRepoByOwnerAndName, canReadRepo } from "@/lib/store";

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const owner = url.searchParams.get('owner');
  const name = url.searchParams.get('name');
  if (!owner || !name) return Response.json({ ok: false, error: 'missing_owner_or_name' }, { status: 400 });
  const u = getUserByUsername(owner) || findOrgBySlug(owner);
  if (!u) return Response.json({ ok: false, error: 'owner_not_found' }, { status: 404 });
  const owner_type = 'username' in u ? 'user' : 'org';
  const owner_id = (u as any).id;
  const repo = findRepoByOwnerAndName(owner_type as any, owner_id, name);
  if (!repo) return Response.json({ ok: false, error: 'repo_not_found' }, { status: 404 });
  const user = currentUserFromRequest(req as any);
  if (!canReadRepo(user?.id ?? null, repo)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  const cwd = ensureRepoWorkspace(owner, name);
  await ensureRepoInitialized(cwd);
  const res = await runStackJet(["remote", "pull"], { cwd });
  return Response.json(res);
}
