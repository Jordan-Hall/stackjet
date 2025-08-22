// StackJet core types (strict and 100% typesafe)
export type ObjectId = `oj_${string}`; // object id prefix for clarity

export interface Identity {
  name: string;
  email?: string;
  keyId?: string;
}

export type SignatureAlg = "ed25519";

export interface Signature {
  keyId: string;
  sig: string; // base64
  alg: SignatureAlg;
  at: number; // epoch seconds
}

export interface EvidenceRef {
  id: ObjectId;
  type: "test" | "benchmark" | "lint" | "coverage" | "log" | "artifact";
  summary?: string;
}

export type SymbolScope = { type: "symbol"; ids: string[] };
export type PathScope = { type: "path"; include: string[]; exclude?: string[] };
export type Scope = SymbolScope | PathScope;

export type IntentKind =
  | "refactor.renameSymbol"
  | "api.deprecate"
  | "dependency.update"
  | "test.addCase"
  | "bug.fix"
  | "docs.update"
  | `custom.${string}`;

export interface Intent<K extends IntentKind = IntentKind, D extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  kind: K;
  data: D;
  scope: Scope;
  evidence?: EvidenceRef[];
  linkedIssues?: string[];
}

export interface TraceStepToolCall {
  tool: string; // provider:tool
  input: unknown;
  output: unknown;
}

export type TraceRole = "tool" | "assistant" | "user" | "system";

export interface TraceStep {
  id: string;
  role: TraceRole;
  toolCall?: TraceStepToolCall;
  message?: string;
  timestamp: number; // epoch seconds
}

export interface Trace {
  id: ObjectId;
  steps: TraceStep[];
  inputDigest: string;
  outputDigest: string;
  metadata?: Record<string, unknown>;
}

export interface CapsuleFileRange {
  path: string;
  content?: string;
  ranges?: Array<[number, number]>;
}

export interface CapsuleSymbolLocation {
  path: string;
  range: [number, number];
}

export interface CapsuleSymbol {
  id: string;
  name: string;
  kind: string;
  locations: CapsuleSymbolLocation[];
}

export interface ContextCapsule {
  id: ObjectId;
  files: CapsuleFileRange[];
  symbols: CapsuleSymbol[];
  graphExcerpt?: ObjectId;
  evidence: EvidenceRef[];
  intentSummary: string;
  privacy: { redactions: number; policyVersion: string };
  build: { toolchain: string[]; env: Record<string, string> };
}

export interface Changeset {
  id: ObjectId;
  parents: ObjectId[];
  tree: ObjectId; // snapshot tree
  intents: Intent[];
  evidence: EvidenceRef[];
  narrative?: string | undefined;
  capsule?: ObjectId;
  author: Identity;
  timestamp: number;
  signatures?: Signature[];
  metadata?: Record<string, unknown>;
}

export interface Commit {
  id: ObjectId;
  parents: ObjectId[];
  tree: ObjectId;
  message?: string | undefined;
  author: Identity;
  timestamp: number;
}

export interface Proposal {
  id: ObjectId;
  title: string;
  description?: string | undefined;
  changesets: ObjectId[]; // in order
  stack?: ObjectId; // optional reference to a stack
  policy: {
    requireNonBreaking: boolean;
    gates: Array<"tests" | "lint" | "security" | "coverage" | "custom">;
  };
  createdBy: Identity;
  createdAt: number;
  status: "open" | "merged" | "rejected";
}

export interface Stack {
  id: ObjectId;
  name: string;
  items: ObjectId[]; // proposal ids in order
  createdBy: Identity;
  createdAt: number;
}

export interface ProviderTool {
  name: string;
}

export interface MCPProvider {
  id: string;
  tools: ProviderTool[];
}

export interface BlobObject {
  id: ObjectId;
  type: "blob";
  // utf8  : plain text
  // utf8c : zlib-deflated UTF-8 string (base64 encoded payload for portability)
  // base64: original binary (uncompressed)
  encoding: "utf8" | "utf8c" | "base64";
  size: number; // uncompressed byte size (for utf8c it is the decompressed size)
  content: string; // utf8 (for utf8), base64(deflated bytes for utf8c), base64(raw) for base64
}

export interface TreeEntry {
  name: string;
  type: "blob" | "tree";
  id: ObjectId;
}

export interface TreeObject {
  id: ObjectId;
  type: "tree";
  entries: TreeEntry[];
}

export interface Refs {
  head?: ObjectId | undefined; // legacy: tree id (kept for compatibility)
  headCommit?: ObjectId | undefined; // current commit id
  main?: ObjectId | undefined; // main commit id
  currentBranch?: string | undefined;
  branches?: Record<string, ObjectId> | undefined; // name -> commit id
  lastChangeset?: ObjectId | undefined;
}

export interface RepoPaths {
  root: string;
  objects: string; // .stackjet/objects
  meta: string; // .stackjet/meta
}

export type Result<T, E extends Error = Error> =
  | { ok: true; value: T }
  | { ok: false; err: E };

export const Branding = {
  product: "StackJet",
  shoutCli: "STACKJET" as const,
};
