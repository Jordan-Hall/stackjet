import { describe, it, expect } from "bun:test";
import { apiDiff, orderProposalsForNonBreakingMerge, orderProposalsByImports } from "../src/stackjet/stack";
import type { Proposal, ObjectId } from "../src/stackjet/types";

function makeProposal(id: string, title: string): Proposal {
  return {
    id: (`oj_${id}`) as ObjectId,
    title,
    changesets: [],
    policy: { requireNonBreaking: true, gates: ["tests"] },
    createdBy: { name: "t" },
    createdAt: Math.floor(Date.now()/1000),
    status: "open",
  };
}

describe("StackJet non-breaking API checker", () => {
  it("flags removal as breaking", () => {
    const base = { "/a.ts": "export function foo(a:number){return a}" };
    const head = { "/a.ts": "export function bar(a:number){return a}" };
    const d = apiDiff(base, head);
    expect(d.breaking).toBe(true);
  });
  it("accepts additive exports", () => {
    const base = { "/a.ts": "export function foo(a:number){return a}" };
    const head = { "/a.ts": "export function foo(a:number){return a}; export const x = 1;" };
    const d = apiDiff(base, head);
    expect(d.breaking).toBe(false);
  });
});

describe("Stack ordering", () => {
  it("stable order by title", () => {
    const p1 = makeProposal("1","B-change");
    const p2 = makeProposal("2","A-change");
    const got = orderProposalsForNonBreakingMerge([p1,p2]);
    expect(got.map(p=>p.id)).toEqual([p2.id, p1.id]);
  });
  it("topological order by imports fallback stable", () => {
    const p1 = makeProposal("1","lib");
    const p2 = makeProposal("2","app");
    const files = new Map<ObjectId, { head: Record<string,string> }>([
      [p1.id, { head: { "/lib.ts": "export const v=1;" } }],
      [p2.id, { head: { "/app.ts": "import './lib.ts'; export const u=2;" } }],
    ]);
    const got = orderProposalsByImports([p1,p2], files);
    expect(got.map(p=>p.id)).toEqual([p1.id, p2.id]);
  });
});
