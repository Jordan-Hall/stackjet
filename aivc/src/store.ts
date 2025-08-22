import { promises as fsp } from "node:fs";
import { join, dirname, relative } from "node:path";
import { newId, sha256Hex, ensureDir, writeFileAtomic, isTextBuffer } from "./util";
import { deflateSync, inflateSync } from 'node:zlib';
import type { BlobObject, ObjectId, RepoPaths, TreeObject, TreeEntry, Refs, Commit } from "./types";
import ignore from "ignore";

export type ObjectType = "blob" | "tree" | "commit" | "changeset" | "intent" | "trace" | "capsule" | "proposal" | "stack" | "embedding";

export interface StoredObject<T = unknown> {
  id: ObjectId;
  type: ObjectType;
  size: number;
  payload: T;
}

export function repoPaths(root: string): RepoPaths {
  return {
    root,
    objects: join(root, ".stackjet", "objects"),
    meta: join(root, ".stackjet", "meta"),
  };
}

function objectPath(paths: RepoPaths, id: ObjectId): string {
  const dir = join(paths.objects, id.slice(0, 6));
  return join(dir, id + ".json");
}

// Public helper to get the path to a stored object JSON by id.
export function getObjectFilePath(paths: RepoPaths, id: ObjectId): string {
  return objectPath(paths, id);
}

export async function writeObject<T>(paths: RepoPaths, type: ObjectType, payload: T): Promise<StoredObject<T>> {
  const json = JSON.stringify(payload);
  const providedId = (payload as any)?.id as string | undefined;
  const id = (providedId && providedId.startsWith("oj_") ? providedId : ("oj_" + sha256Hex(`${type}:` + json))) as ObjectId;
  const obj: StoredObject<T> = { id, type, size: json.length, payload };
  const p = objectPath(paths, id);
  await ensureDir(dirname(p));
  await writeFileAtomic(p, JSON.stringify(obj));
  return obj;
}

export async function readObject<T>(paths: RepoPaths, id: ObjectId): Promise<StoredObject<T>> {
  const p = objectPath(paths, id);
  const raw = await fsp.readFile(p, "utf8");
  const obj = JSON.parse(raw) as StoredObject<T>;
  return obj;
}

// Read raw stored JSON string for an object id (for remote push passthrough)
export async function readObjectRaw(paths: RepoPaths, id: ObjectId): Promise<string> {
  const p = objectPath(paths, id);
  return await fsp.readFile(p, "utf8");
}

export async function hasObject(paths: RepoPaths, id: ObjectId): Promise<boolean> {
  try { await fsp.access(objectPath(paths, id)); return true; } catch { return false; }
}

export async function listObjectsByType<T = unknown>(paths: RepoPaths, type: ObjectType): Promise<Array<StoredObject<T>>> {
  const out: Array<StoredObject<T>> = [];
  let dirs: string[] = [];
  try {
    dirs = (await fsp.readdir(paths.objects, { withFileTypes: true })).filter(d=>d.isDirectory()).map(d=>join(paths.objects, d.name));
  } catch {
    return out;
  }
  for (const d of dirs) {
    const files = await fsp.readdir(d);
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      const p = join(d, file);
      try {
        const raw = await fsp.readFile(p, "utf8");
        const obj = JSON.parse(raw) as StoredObject<T>;
        if (obj.type === type) out.push(obj);
      } catch {
        // ignore corrupt entries
      }
    }
  }
  return out;
}

export interface WriteBlobOptions { allowCompression?: boolean; minCompressSize?: number; }
export async function writeBlob(paths: RepoPaths, buf: Buffer, opts: WriteBlobOptions = {}): Promise<BlobObject> {
  const isText = isTextBuffer(buf);
  let encoding: BlobObject["encoding"] = isText ? "utf8" : "base64";
  let content: string;
  const size = buf.byteLength;
  if (isText) {
    const text = buf.toString('utf8');
    if (opts.allowCompression && size >= (opts.minCompressSize ?? 256)) {
      try {
        const deflated = deflateSync(Buffer.from(text,'utf8'));
        if (deflated.length + 8 < size) { // basic win threshold (header slack)
          encoding = 'utf8c';
          content = deflated.toString('base64');
        } else {
          content = text;
        }
      } catch {
        content = text;
      }
    } else {
      content = text;
    }
  } else {
    content = buf.toString('base64');
  }
  const id = ("oj_" + sha256Hex(`blob:${encoding}:${size}:` + (encoding === 'utf8' ? content : sha256Hex(content)))) as ObjectId;
  const blob: BlobObject = { id, type: 'blob', encoding, size, content };
  await writeObject(paths, 'blob', blob);
  return blob;
}

export async function writeTree(paths: RepoPaths, entries: TreeEntry[]): Promise<TreeObject> {
  const id = ("oj_" + sha256Hex("tree:" + JSON.stringify(entries))) as ObjectId;
  const tree: TreeObject = { id, type: "tree", entries: entries.slice().sort((a, b) => a.name.localeCompare(b.name)) };
  await writeObject(paths, "tree", tree);
  return tree;
}

export async function readTree(paths: RepoPaths, id: ObjectId): Promise<TreeObject> {
  const obj = await readObject<TreeObject>(paths, id);
  return obj.payload;
}

export async function readRefs(paths: RepoPaths): Promise<Refs> {
  const p = join(paths.meta, "refs.json");
  try { return JSON.parse(await fsp.readFile(p, "utf8")) as Refs; } catch { return {}; }
}

export async function writeRefs(paths: RepoPaths, refs: Refs): Promise<void> {
  await ensureDir(paths.meta);
  await writeFileAtomic(join(paths.meta, "refs.json"), JSON.stringify(refs, null, 2));
}

export interface SnapshotOptions { ignoreGlobs?: string[] }

async function readIgnoreFile(root: string): Promise<string[]> {
  try {
    const raw = await fsp.readFile(join(root, ".stackjetignore"), "utf8");
    return raw.split(/\r?\n/).map(l=>l.trim()).filter(l=>l && !l.startsWith('#'));
  } catch { return []; }
}

export async function snapshotWorkingTree(paths: RepoPaths, opts: SnapshotOptions = {}): Promise<TreeObject> {
  const fileIgnores = await readIgnoreFile(paths.root);
  const ig = ignore().add([".stackjet", ".stackjet/", ".git", ".git/", ".stackjetignore", "node_modules/", ...fileIgnores, ...(opts.ignoreGlobs ?? [])]);
  async function walk(dir: string, rel = ""): Promise<TreeEntry[]> {
    const items = await fsp.readdir(dir, { withFileTypes: true });
    const entries: TreeEntry[] = [];
    for (const it of items) {
      const name = it.name;
      const r = rel ? `${rel}/${name}` : name;
      if (ig.ignores(r)) continue;
      const full = join(dir, name);
      if (it.isDirectory()) {
        const childEntries = await walk(full, r);
        const childTree = await writeTree(paths, childEntries);
        entries.push({ name, type: "tree", id: childTree.id });
      } else if (it.isFile()) {
        const buf = await fsp.readFile(full);
        const blob = await writeBlob(paths, buf);
        entries.push({ name, type: "blob", id: blob.id });
      }
    }
    return entries;
  }
  const entries = await walk(paths.root);
  return writeTree(paths, entries);
}

export interface TreeDiffEntry {
  path: string;
  kind: "add" | "delete" | "modify";
  a?: ObjectId; // old
  b?: ObjectId; // new
}

export function diffTrees(a: TreeObject, b: TreeObject, aTrees: Map<ObjectId, TreeObject>, bTrees: Map<ObjectId, TreeObject>): TreeDiffEntry[] {
  const out: TreeDiffEntry[] = [];
  const aMap = new Map(a.entries.map((e) => [e.name, e] as const));
  const bMap = new Map(b.entries.map((e) => [e.name, e] as const));
  const names = new Set([...aMap.keys(), ...bMap.keys()]);
  for (const name of names) {
    const ae = aMap.get(name);
    const be = bMap.get(name);
    if (!ae && be) {
      out.push({ path: name, kind: "add", b: be.id });
    } else if (ae && !be) {
      out.push({ path: name, kind: "delete", a: ae.id });
    } else if (ae && be) {
      if (ae.type !== be.type || ae.id !== be.id) {
        out.push({ path: name, kind: "modify", a: ae.id, b: be.id });
      }
    }
  }
  return out;
}

export interface TextDiffHunk { aStart: number; aLines: number; bStart: number; bLines: number; lines: string[] }

export function diffText(a: string, b: string): TextDiffHunk[] {
  const aLines = a.split(/\r?\n/);
  const bLines = b.split(/\r?\n/);
  const n = aLines.length, m = bLines.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const down = (dp[i + 1]![j]!) as number;
      const right = (dp[i]![j + 1]!) as number;
      const diag = (dp[i + 1]![j + 1]!) as number;
      dp[i]![j] = aLines[i] === bLines[j] ? diag + 1 : Math.max(down, right);
    }
  }
  const lines: string[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (aLines[i] === bLines[j]) { lines.push(' ' + aLines[i]); i++; j++; }
  else if ((dp[i + 1]![j] as number) >= (dp[i]![j + 1] as number)) { lines.push('-' + aLines[i]); i++; }
    else { lines.push('+' + bLines[j]); j++; }
  }
  while (i < n) { lines.push('-' + aLines[i++]); }
  while (j < m) { lines.push('+' + bLines[j++]); }
  const hunk: TextDiffHunk = { aStart: 1, aLines: n, bStart: 1, bLines: m, lines };
  return a === b ? [] : [hunk];
}

export async function collectFlatBlobs(paths: RepoPaths, treeId: ObjectId, prefix = ""): Promise<Map<string, { blob: ObjectId; encoding: "utf8" | "base64"; content?: string }>> {
  const out = new Map<string, { blob: ObjectId; encoding: "utf8" | "base64"; content?: string }>();
  const tree = await readTree(paths, treeId);
  for (const e of tree.entries) {
    const full = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.type === "tree") {
      const sub = await collectFlatBlobs(paths, e.id, full);
      for (const [k, v] of sub) out.set(k, v);
    } else {
      const b = await readBlob(paths, e.id);
      if (b.encoding === "utf8") out.set('/' + full, { blob: b.id, encoding: 'utf8', content: b.content });
      else out.set('/' + full, { blob: b.id, encoding: 'base64' });
    }
  }
  return out;
}

export async function writeFlatTextTree(paths: RepoPaths, files: Record<string, string>): Promise<ObjectId> {
  // files keys are like "/path/to.txt"
  interface Node { kind: 'tree'; children: Map<string, Node | { kind: 'blob'; content: string }> }
  const root: Node = { kind: 'tree', children: new Map() };
  for (const [p, content] of Object.entries(files)) {
    const parts = p.replace(/^\/+/, '').split('/');
    let node: Node = root;
    for (let i = 0; i < parts.length; i++) {
      const part: string = parts[i]!;
      const last = i === parts.length - 1;
      if (last) {
        node.children.set(part, { kind: 'blob', content });
      } else {
        let next = node.children.get(part) as Node | undefined;
        if (!next || (next as any).kind !== 'tree') {
          next = { kind: 'tree', children: new Map() };
          node.children.set(part, next);
        }
        node = next;
      }
    }
  }
  async function writeNode(n: Node): Promise<ObjectId> {
    const entries: TreeEntry[] = [];
    for (const [name, child] of n.children) {
      if ((child as any).kind === 'tree') {
        const id = await writeNode(child as Node);
        entries.push({ name, type: 'tree', id });
      } else {
        const blob = await writeBlob(paths, Buffer.from((child as any).content, 'utf8'));
        entries.push({ name, type: 'blob', id: blob.id });
      }
    }
    const tree = await writeTree(paths, entries);
    return tree.id;
  }
  return writeNode(root);
}

// Build a tree from a flat mapping of paths to either new text content or existing blob ids (for binary reuse)
export async function writeFlatMixedTree(paths: RepoPaths, files: Record<string, { text?: string; blob?: ObjectId }>): Promise<ObjectId> {
  interface Node { kind: 'tree'; children: Map<string, Node | { kind: 'blobText'; content: string } | { kind: 'blobRef'; id: ObjectId }> }
  const root: Node = { kind: 'tree', children: new Map() };
  for (const [p, val] of Object.entries(files)) {
    const parts = p.replace(/^\/+/, '').split('/');
    let node: Node = root;
    for (let i = 0; i < parts.length; i++) {
      const part: string = parts[i]!;
      const last = i === parts.length - 1;
      if (last) {
        if (val.text !== undefined) node.children.set(part, { kind: 'blobText', content: val.text });
        else if (val.blob) node.children.set(part, { kind: 'blobRef', id: val.blob });
      } else {
        let next = node.children.get(part) as Node | undefined;
        if (!next || (next as any).kind !== 'tree') {
          next = { kind: 'tree', children: new Map() };
          node.children.set(part, next);
        }
        node = next;
      }
    }
  }
  async function writeNode(n: Node): Promise<ObjectId> {
    const entries: TreeEntry[] = [];
    for (const [name, child] of n.children) {
      if ((child as any).kind === 'tree') {
        const id = await writeNode(child as Node);
        entries.push({ name, type: 'tree', id });
      } else if ((child as any).kind === 'blobText') {
        const blob = await writeBlob(paths, Buffer.from((child as any).content, 'utf8'));
        entries.push({ name, type: 'blob', id: blob.id });
      } else {
        const id = (child as any).id as ObjectId;
        entries.push({ name, type: 'blob', id });
      }
    }
    const tree = await writeTree(paths, entries);
    return tree.id;
  }
  return writeNode(root);
}

export async function diffTreesRecursive(paths: RepoPaths, a: ObjectId, b: ObjectId, prefix = ""): Promise<TreeDiffEntry[]> {
  const aTree = await readTree(paths, a);
  const bTree = await readTree(paths, b);
  const out: TreeDiffEntry[] = [];
  const aMap = new Map(aTree.entries.map((e) => [e.name, e] as const));
  const bMap = new Map(bTree.entries.map((e) => [e.name, e] as const));
  const names = new Set([...aMap.keys(), ...bMap.keys()]);
  for (const name of names) {
    const ae = aMap.get(name);
    const be = bMap.get(name);
    const full = prefix ? `${prefix}/${name}` : name;
    if (!ae && be) {
      if (be.type === "tree") {
        // everything under new tree is an add at directory root
        out.push({ path: full, kind: "add", b: be.id });
      } else {
        out.push({ path: full, kind: "add", b: be.id });
      }
    } else if (ae && !be) {
      out.push({ path: full, kind: "delete", a: ae.id });
    } else if (ae && be) {
      if (ae.type === "tree" && be.type === "tree") {
        const child = await diffTreesRecursive(paths, ae.id, be.id, full);
        out.push(...child);
      } else if (ae.id !== be.id || ae.type !== be.type) {
        out.push({ path: full, kind: "modify", a: ae.id, b: be.id });
      }
    }
  }
  return out;
}

export async function readBlob(paths: RepoPaths, id: ObjectId): Promise<BlobObject> {
  const obj = await readObject<BlobObject>(paths, id);
  const payload = obj.payload;
  if (payload.encoding === 'utf8c') {
    try {
      const raw = Buffer.from(payload.content, 'base64');
      const decompressed = inflateSync(raw).toString('utf8');
      return { ...payload, encoding: 'utf8', content: decompressed };
    } catch {
      // fall back returning as-is if decompression fails
      return { ...payload, encoding: 'utf8', content: '' };
    }
  }
  return payload;
}

export async function readCommitObject(paths: RepoPaths, id: ObjectId): Promise<Commit> {
  const obj = await readObject<Commit>(paths, id);
  return obj.payload;
}

// Write a pre-serialized stored object JSON by id (used for pulling from remotes)
export async function writeObjectRaw(paths: RepoPaths, id: ObjectId, raw: string): Promise<void> {
  const p = objectPath(paths, id);
  await ensureDir(dirname(p));
  await writeFileAtomic(p, raw);
}

// Collect the transitive closure of tree and blob ids reachable from a tree id (including the tree ids themselves)
export async function collectIdsForTree(paths: RepoPaths, treeId: ObjectId, out?: Set<ObjectId>): Promise<Set<ObjectId>> {
  const acc = out ?? new Set<ObjectId>();
  if (acc.has(treeId)) return acc;
  acc.add(treeId);
  const tree = await readTree(paths, treeId);
  for (const e of tree.entries) {
    if (e.type === "tree") {
      await collectIdsForTree(paths, e.id, acc);
    } else {
      acc.add(e.id);
    }
  }
  return acc;
}

// Collect commit id and all reachable tree/blob ids from its tree
export async function collectIdsForCommit(paths: RepoPaths, commitId: ObjectId): Promise<Set<ObjectId>> {
  const acc = new Set<ObjectId>();
  acc.add(commitId);
  const c = await readCommitObject(paths, commitId);
  await collectIdsForTree(paths, c.tree, acc);
  return acc;
}

// Try to resolve either a tree id directly, or a commit id to its tree id.
export async function resolveTreeId(paths: RepoPaths, id: ObjectId): Promise<ObjectId | undefined> {
  try {
    const obj = await readObject<any>(paths, id);
    if ((obj as any).type === "tree") return id;
    if ((obj as any).type === "commit") return (obj.payload?.tree as ObjectId | undefined);
    return undefined;
  } catch {
    return undefined;
  }
}

export async function materializeTreeToMap(paths: RepoPaths, id: ObjectId, prefix = ""): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const tree = await readTree(paths, id);
  for (const entry of tree.entries) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.type === "tree") {
      const sub = await materializeTreeToMap(paths, entry.id, name);
      for (const [k, v] of Object.entries(sub)) out[k] = v;
    } else {
      const blob = await readBlob(paths, entry.id);
      if (blob.encoding === "utf8") {
        out["/" + name] = blob.content;
      } else {
        // binary file: skip from API diff context
      }
    }
  }
  return out;
}

export async function writeProposalFiles(paths: RepoPaths, id: ObjectId, base: Record<string, string>, head: Record<string, string>, meta?: { baseTreeId?: ObjectId; headTreeId?: ObjectId }): Promise<void> {
  const p = join(paths.meta, "proposals", `${id}.files.json`);
  await ensureDir(dirname(p));
  await writeFileAtomic(p, JSON.stringify({ base, head, meta }));
}

export async function readProposalFiles(paths: RepoPaths, id: ObjectId): Promise<{ base: Record<string, string>; head: Record<string, string>; meta?: { baseTreeId?: ObjectId; headTreeId?: ObjectId } } | undefined> {
  const p = join(paths.meta, "proposals", `${id}.files.json`);
  try { return JSON.parse(await fsp.readFile(p, "utf8")) as { base: Record<string,string>; head: Record<string,string>; meta?: { baseTreeId?: ObjectId; headTreeId?: ObjectId } }; } catch { return undefined; }
}

export interface ThreeWayMergeResult { treeId: ObjectId; conflicts: string[] }

// Perform a simplistic three-way merge at the file level with conflict markers for text files.
export async function threeWayMergeTrees(paths: RepoPaths, baseTree: ObjectId, oursTree: ObjectId, theirsTree: ObjectId): Promise<ThreeWayMergeResult> {
  const base = await collectFlatBlobs(paths, baseTree);
  const ours = await collectFlatBlobs(paths, oursTree);
  const theirs = await collectFlatBlobs(paths, theirsTree);
  const pathsSet = new Set<string>([...base.keys(), ...ours.keys(), ...theirs.keys()]);
  const out: Record<string, { text?: string; blob?: ObjectId }> = {};
  const conflicts: string[] = [];
  for (const p of pathsSet) {
    const b = base.get(p);
    const o = ours.get(p);
    const t = theirs.get(p);
    // Case: file deleted on both
    if (!o && !t) continue;
    // Equal on both sides (including adds): prefer ours
    if (o && t && o.blob === t.blob) { out[p] = o.encoding === 'utf8' ? { text: o.content! } : { blob: o.blob }; continue; }
    // Only one side changed relative to base
    const sameOB = !!(o && b && o.blob === b.blob) || (!o && !b);
    const sameTB = !!(t && b && t.blob === b.blob) || (!t && !b);
    if (!sameOB && sameTB) { // ours changed, theirs same as base
      if (o) out[p] = o.encoding === 'utf8' ? { text: o.content! } : { blob: o.blob };
      else { /* ours deleted */ }
      continue;
    }
    if (sameOB && !sameTB) { // theirs changed, ours same as base
      if (t) out[p] = t.encoding === 'utf8' ? { text: t.content! } : { blob: t.blob };
      else { /* theirs deleted */ }
      continue;
    }
    // Both changed relative to base -> potential conflict
    // If any side deleted while the other modified/add: conflict
    if (!o || !t) {
      conflicts.push(p);
      if (o && o.encoding === 'utf8') {
        out[p] = { text: [
          '<<<<<<< OURS',
          o.content ?? '',
          '=======',
          t ? (t.encoding === 'utf8' ? (t.content ?? '') : '[binary theirs]') : '[deleted]',
          '>>>>>>> THEIRS',
        ].join('\n') };
      } else if (t && t.encoding === 'utf8') {
        out[p] = { text: [
          '<<<<<<< OURS',
          o ? (o.encoding === 'utf8' ? (o.content ?? '') : '[binary ours]') : '[deleted]',
          '=======',
          t.content ?? '',
          '>>>>>>> THEIRS',
        ].join('\n') };
      } else {
        // binary conflict or delete-vs-binary: keep ours if present
        if (o) out[p] = { blob: o.blob };
        else if (t) out[p] = { blob: t.blob };
      }
      continue;
    }
    // Both present and different
    if (o.encoding === 'utf8' && t.encoding === 'utf8') {
      // Text conflict marker
      conflicts.push(p);
      out[p] = { text: [
        '<<<<<<< OURS',
        o.content ?? '',
        '=======',
        t.content ?? '',
        '>>>>>>> THEIRS',
      ].join('\n') };
    } else {
      // Binary conflict: prefer ours but mark conflict
      conflicts.push(p);
      out[p] = { blob: o.blob };
    }
  }
  const treeId = await writeFlatMixedTree(paths, out);
  return { treeId, conflicts };
}
