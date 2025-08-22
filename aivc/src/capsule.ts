import type { ContextCapsule, EvidenceRef, ObjectId } from "./types";
import { newId } from "./util";

export interface CapsuleBuildInput {
  files: Array<{ path: string; content: string }>;
  symbols?: Array<{ id: string; name: string; kind: string; locations: Array<{ path: string; range: [number, number] }> }>;
  evidence?: EvidenceRef[];
  intentSummary?: string;
}

export function buildCapsule(input: CapsuleBuildInput): ContextCapsule {
  const id = newId();
  const files = input.files.map((f) => ({ path: f.path, content: f.content }));
  const symbols = input.symbols ?? [];
  const evidence = input.evidence ?? [];
  const intentSummary = input.intentSummary ?? "";
  const capsule: ContextCapsule = {
    id,
    files,
    symbols,
    evidence,
    intentSummary,
    privacy: { redactions: 0, policyVersion: "local" },
    build: { toolchain: [], env: {} },
  };
  return capsule;
}
