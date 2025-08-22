import { NextRequest } from "next/server";
import { runStackJet, ensureRepoWorkspace, ensureRepoInitialized } from "../_utils";

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const owner = url.searchParams.get('owner');
  const name = url.searchParams.get('name');
  if (owner && name) {
    const cwd = ensureRepoWorkspace(owner, name);
    await ensureRepoInitialized(cwd);
    const res = await runStackJet(["snapshot"], { cwd });
    return Response.json(res);
  }
  // fallback: current working dir
  const res = await runStackJet(["snapshot"]);
  return Response.json(res);
}
