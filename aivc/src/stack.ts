import type { ObjectId, Proposal, Stack } from "./types";
import ts from "typescript";

export interface GateResult { ok: boolean; reason?: string }

export interface APIDiffItem {
  kind: "add" | "remove" | "change";
  symbol: string;
  detail?: string;
}

export interface APIDiffResult {
  breaking: boolean;
  items: APIDiffItem[];
}

function extractPublicAPI(prog: ts.Program): Map<string, string> {
  const checker = prog.getTypeChecker();
  const result = new Map<string, string>();
  for (const sf of prog.getSourceFiles()) {
    if (sf.fileName.includes("node_modules")) continue;
    if (sf.isDeclarationFile) continue;
    ts.forEachChild(sf, (node) => {
      // exported declarations
      if ((ts.getCombinedNodeFlags(node as any) & ts.NodeFlags.ExportContext) !== 0 || (ts.getCombinedModifierFlags(node as any) & ts.ModifierFlags.Export) !== 0) {
        const sym = (node as any).symbol as ts.Symbol | undefined;
        if (!sym) return;
        let name = checker.getFullyQualifiedName(sym);
        if (!name || name === (sym.getName?.() ?? "")) {
          name = `${sf.fileName}::${sym.getName?.() ?? "<unknown>"}`;
        }
        let typeStr: string | undefined;
        try {
          typeStr = checker.typeToString(checker.getTypeAtLocation(node));
        } catch {
          // ignore
        }
        if (!typeStr) {
          // Fallback to textual signature
          typeStr = node.getText(sf).replace(/\s+/g, " ").slice(0, 4000);
        }
        result.set(name, typeStr);
      }
    });
  }
  return result;
}

export function apiDiff(baseFiles: Record<string, string>, headFiles: Record<string, string>): APIDiffResult {
  const compilerOpts: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, skipLibCheck: true, noLib: true };
  const baseHost = ts.createCompilerHost(compilerOpts, true);
  baseHost.readFile = (file) => baseFiles[file];
  baseHost.fileExists = (file) => Object.hasOwn(baseFiles, file);
  const headHost = ts.createCompilerHost(compilerOpts, true);
  headHost.readFile = (file) => headFiles[file];
  headHost.fileExists = (file) => Object.hasOwn(headFiles, file);
  const baseProg = ts.createProgram(Object.keys(baseFiles), compilerOpts, baseHost);
  const headProg = ts.createProgram(Object.keys(headFiles), compilerOpts, headHost);
  const a = extractPublicAPI(baseProg);
  const b = extractPublicAPI(headProg);
  const items: APIDiffItem[] = [];
  for (const [name, type] of a) {
    if (!b.has(name)) items.push({ kind: "remove", symbol: name });
    else if (b.get(name) !== type) items.push({ kind: "change", symbol: name, detail: `${type} -> ${b.get(name)}` });
  }
  for (const [name, type] of b) {
    if (!a.has(name)) items.push({ kind: "add", symbol: name });
  }
  const breaking = items.some((i) => i.kind === "remove" || i.kind === "change");
  return { breaking, items };
}

export function orderProposalsForNonBreakingMerge(proposals: Proposal[]): Proposal[] {
  // Without file-level context, use stable title sort as a deterministic order.
  return proposals.slice().sort((x, y) => x.title.localeCompare(y.title));
}

export function checkProposalGates(p: Proposal, baseFiles: Record<string, string>, headFiles: Record<string, string>): GateResult {
  if (!p.policy.requireNonBreaking) return { ok: true };
  const res = apiDiff(baseFiles, headFiles);
  if (res.breaking) return { ok: false, reason: `Breaking API changes: ${res.items.filter(i=>i.kind!=='add').length}` };
  return { ok: true };
}

export function canMergeStackAllAccepted(stack: Stack, proposals: Map<ObjectId, Proposal>, fileSnapshots: Map<ObjectId, { base: Record<string, string>; head: Record<string, string> }>): { ok: boolean; failed?: ObjectId[] } {
  const failed: ObjectId[] = [];
  for (const id of stack.items) {
    const p = proposals.get(id);
    if (!p) { failed.push(id); continue; }
    const snaps = fileSnapshots.get(id);
    if (!snaps) { failed.push(id); continue; }
    const res = checkProposalGates(p, snaps.base, snaps.head);
    if (!res.ok) failed.push(id);
  }
  return failed.length === 0 ? { ok: true } : { ok: false, failed };
}

function parseImports(files: Record<string, string>): Map<string, Set<string>> {
  const opts: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, noLib: true };
  const host = ts.createCompilerHost(opts, true);
  host.readFile = (f) => files[f];
  host.fileExists = (f) => Object.hasOwn(files, f);
  const prog = ts.createProgram(Object.keys(files), opts, host);
  const graph = new Map<string, Set<string>>();
  for (const sf of prog.getSourceFiles()) {
    if (sf.isDeclarationFile) continue;
    const from = sf.fileName;
    const set = graph.get(from) ?? new Set<string>();
    graph.set(from, set);
    ts.forEachChild(sf, (node) => {
      if (ts.isImportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        set.add(node.moduleSpecifier.text);
      }
      if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        set.add(node.moduleSpecifier.text);
      }
    });
  }
  return graph;
}

export function orderProposalsByImports(proposals: Proposal[], filesByProposal: Map<ObjectId, { head: Record<string, string> }>): Proposal[] {
  // Build file-level import graph and lift to proposal-level graph
  const edges = new Map<ObjectId, Set<ObjectId>>();
  const idByFile = new Map<string, ObjectId>();
  for (const p of proposals) {
    const f = filesByProposal.get(p.id);
    if (!f) continue;
    for (const file of Object.keys(f.head)) idByFile.set(file, p.id);
  }
  for (const p of proposals) edges.set(p.id, new Set());
  for (const p of proposals) {
    const f = filesByProposal.get(p.id); if (!f) continue;
    const graph = parseImports(f.head);
    for (const [from, imps] of graph) {
      for (const mod of imps) {
        // resolve only relative specifiers
        if (mod.startsWith("./") || mod.startsWith("../")) {
          const target = idByFile.get(mod);
          if (target && target !== p.id) edges.get(p.id)?.add(target);
        }
      }
    }
  }
  // Topological sort (Kahn)
  const indeg = new Map<ObjectId, number>();
  for (const id of edges.keys()) indeg.set(id, 0);
  for (const [from, tos] of edges) for (const to of tos) indeg.set(to, (indeg.get(to) ?? 0) + 1);
  const queue: ObjectId[] = [];
  for (const [id, d] of indeg) if (d === 0) queue.push(id);
  const order: ObjectId[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const to of edges.get(id) ?? []) {
      indeg.set(to, (indeg.get(to) ?? 1) - 1);
      if ((indeg.get(to) ?? 0) === 0) queue.push(to);
    }
  }
  // If cycle, append remaining in stable order
  const remaining = proposals.map(p=>p.id).filter(id=>!order.includes(id));
  const finalOrder = [...order, ...remaining];
  const byId = new Map(proposals.map(p=>[p.id, p] as const));
  return finalOrder.map(id => byId.get(id)!).filter(Boolean);
}
