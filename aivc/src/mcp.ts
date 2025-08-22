import { promises as fsp } from "node:fs";
import { join, resolve } from "node:path";
import { writeObject, diffTreesRecursive, materializeTreeToMap, readRefs, resolveTreeId } from "./store";
import { sha256Hex } from "./util";
import type { RepoPaths, MCPProvider, Trace, TraceStep, ObjectId } from "./types";

export interface MCPRunInput {
  providerId: string;
  tool: string;
  input: unknown;
  model?: string;
}

export interface MCPRunResult {
  output: unknown;
  traceId: ObjectId;
  step: TraceStep;
}

export async function readProviders(paths: RepoPaths): Promise<MCPProvider[]> {
  try {
    const p = join(paths.root, ".stackjet", "mcp", "providers.json");
    const raw = await fsp.readFile(p, "utf8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function writeProviders(paths: RepoPaths, list: MCPProvider[]): Promise<void> {
  const p = join(paths.root, ".stackjet", "mcp");
  await fsp.mkdir(p, { recursive: true });
  await fsp.writeFile(join(p, "providers.json"), JSON.stringify(list, null, 2), "utf8");
}

function isWithinRepo(root: string, target: string): boolean {
  const r = resolve(root);
  const t = resolve(root, target);
  return t === r || t.startsWith(r + "\\") || t.startsWith(r + "/");
}

async function runBuiltinTool(paths: RepoPaths, tool: string, input: any): Promise<unknown> {
  try {
  switch (tool) {
    case "echo":
      return input;
    case "file.read": {
      const p = String(input?.path ?? "");
      if (!p) throw new Error("path required");
      if (!isWithinRepo(paths.root, p)) throw new Error("path outside repo");
      const buf = await fsp.readFile(resolve(paths.root, p));
      const max = 256 * 1024;
      if (buf.byteLength > max) return { error: "file too large", size: buf.byteLength };
      const latin1 = buf.toString("latin1");
      if (/\x00/.test(latin1)) return { error: "binary file" };
      return { path: p, content: buf.toString("utf8") };
    }
    case "repo.diff": {
      const aReq = input?.a as string | undefined;
      const bReq = input?.b as string | undefined;
      if (!aReq || !bReq) throw new Error("a and b required");
      const aTree = await resolveTreeId(paths, aReq as any);
      const bTree = await resolveTreeId(paths, bReq as any);
      if (!aTree || !bTree) return { error: "invalid tree/commit id" };
      const res = await diffTreesRecursive(paths, aTree, bTree);
      return { changes: res };
    }
    case "repo.context": {
      // Build a simple capsule from current HEAD tree
      const refs = await readRefs(paths);
      const headTree = refs.head as any;
      if (!headTree) return { files: [] };
      const resolved = await resolveTreeId(paths, headTree);
      if (!resolved) return { files: [] };
      const files = await materializeTreeToMap(paths, resolved);
      const arr = Object.entries(files).map(([path, content]) => ({ path, content }));
      return { files: arr };
    }
    default:
      return { ok: true };
  }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function runToolAndCaptureTrace(paths: RepoPaths, args: MCPRunInput): Promise<MCPRunResult> {
  const providers = await readProviders(paths);
  let provider = providers.find((p) => p.id === args.providerId);
  if (!provider && args.providerId === "builtin") {
    provider = { id: "builtin", tools: [{ name: "echo" }, { name: "file.read" }, { name: "repo.diff" }, { name: "repo.context" }] };
  }
  if (!provider) throw new Error("provider not found");
  if (!provider.tools.some((t) => t.name === args.tool)) throw new Error("tool not found in provider");

  let output: unknown;
  if (args.providerId === "builtin") {
    output = await runBuiltinTool(paths, args.tool, args.input);
  } else {
    output = { accepted: true };
  }

  const now = Math.floor(Date.now() / 1000);
  const step: TraceStep = {
    id: crypto.randomUUID(),
    role: "tool",
    toolCall: { tool: `${args.providerId}:${args.tool}`, input: args.input, output },
    timestamp: now,
  };
  const trace: Trace = {
    id: ("oj_" + sha256Hex(JSON.stringify({ args, step }))) as ObjectId,
    steps: [step],
    inputDigest: sha256Hex(JSON.stringify(args.input ?? null)),
    outputDigest: sha256Hex(JSON.stringify(output ?? null)),
    metadata: { provider: args.providerId, model: args.model ?? "mcp-run" },
  };
  const stored = await writeObject(paths, "trace", trace);
  return { output, traceId: stored.id, step };
}
