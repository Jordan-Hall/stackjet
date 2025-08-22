import { NextRequest } from "next/server";
import { runStackJet } from "../_utils";

export const runtime = 'nodejs';

export async function POST(_req: NextRequest) {
  const res = await runStackJet(["init"]);
  return Response.json(res);
}
