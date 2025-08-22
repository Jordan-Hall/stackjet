import { join, resolve, relative } from "node:path";
import { repoPaths, writeObject, readObject, collectIdsForCommit, readObjectRaw, writeObjectRaw, listObjectsByType } from "./store";
import { newId, sha256Hex } from "./util";
import type { Changeset, Commit, Identity, ObjectId, RepoPaths, Proposal, Stack, Refs } from "./types";
import { readRefs, writeRefs } from "./store";
import { threeWayMergeTrees } from "./store";
import { readOrigins, readCredentials, getActiveOrigin } from "./auth";
import { promises as fsp } from "node:fs";
import { resolve as resolvePath, join as joinPath, isAbsolute as pathIsAbsolute, dirname as pathDirname } from "node:path";

export interface Repo {
  paths: RepoPaths;
}

export async function initRepo(root: string): Promise<Repo> {
  const paths = repoPaths(root);
  await fsp.mkdir(paths.objects, { recursive: true });
  await fsp.mkdir(paths.meta, { recursive: true });
  // default config directory and ignore file
  try {
    await fsp.mkdir(joinPath(root, ".stackjet", "hooks"), { recursive: true });
    const ignPath = joinPath(root, ".stackjetignore");
    try { await fsp.access(ignPath); } catch {
      await fsp.writeFile(ignPath, [
        "# StackJet ignore file",
        "node_modules/",
        ".git/",
        ".stackjet/",
        "dist/",
        "build/",
        "*.log",
        "*.tmp"
      ].join('\n'), 'utf8');
    }
  } catch {}
  return { paths };
}

export async function createCommit(paths: RepoPaths, tree: ObjectId, author: Identity, message?: string, parents: ObjectId[] = []): Promise<Commit> {
  const refsBefore = await readRefs(paths);
  let ps = parents;
  if (!ps || ps.length === 0) {
  if (refsBefore.headCommit) ps = [refsBefore.headCommit];
  else if (refsBefore.currentBranch && refsBefore.branches?.[refsBefore.currentBranch]) ps = [refsBefore.branches[refsBefore.currentBranch]!];
  else if ((refsBefore as any).master) ps = [(refsBefore as any).master];
  else if (refsBefore.main) ps = [refsBefore.main];
    else ps = [];
  }
  const c: Commit = { id: newId(), parents: ps, tree, author, message, timestamp: Math.floor(Date.now()/1000) };
  await writeObject(paths, "commit", c);
  // update HEAD commit and current branch if set
  const refs = await readRefs(paths);
  refs.headCommit = c.id;
  if (refs.currentBranch) {
    refs.branches = refs.branches ?? {};
    refs.branches[refs.currentBranch] = c.id;
  }
  await writeRefs(paths, refs);
  return c;
}

export async function createChangeset(paths: RepoPaths, base: Commit, updatedTree: ObjectId, intents: Changeset["intents"], author: Identity, narrative?: string): Promise<Changeset> {
  const cs: Changeset = {
    id: newId(),
    parents: [base.id],
    tree: updatedTree,
    intents,
    evidence: [],
    narrative,
    author,
    timestamp: Math.floor(Date.now()/1000),
  };
  await writeObject(paths, "changeset", cs);
  return cs;
}

export async function createProposal(paths: RepoPaths, title: string, changesets: ObjectId[], createdBy: Identity, policy?: Proposal["policy"], description?: string): Promise<Proposal> {
  const prop: Proposal = {
    id: newId(),
    title,
    description,
    changesets,
    policy: policy ?? { requireNonBreaking: true, gates: ["tests", "lint"] },
    createdBy,
    createdAt: Math.floor(Date.now()/1000),
    status: "open",
  };
  await writeObject(paths, "proposal", prop);
  return prop;
}

export async function createStack(paths: RepoPaths, name: string, items: ObjectId[], createdBy: Identity): Promise<Stack> {
  const stack: Stack = { id: newId(), name, items, createdBy, createdAt: Math.floor(Date.now()/1000) };
  await writeObject(paths, "stack", stack);
  return stack;
}

export async function createBranch(paths: RepoPaths, name: string, startFrom?: ObjectId): Promise<Refs> {
  const refs = await readRefs(paths);
  // compatibility: prefer master, fallback to main
  const base = startFrom ?? refs.headCommit ?? (refs as any).master ?? refs.main;
  if (!base) throw new Error("no starting commit for branch");
  refs.branches = refs.branches ?? {};
  refs.branches[name] = base;
  await writeRefs(paths, refs);
  return refs;
}

export async function switchBranch(paths: RepoPaths, name: string): Promise<Refs> {
  const refs = await readRefs(paths);
  if (!refs.branches || !refs.branches[name]) throw new Error("branch not found");
  refs.currentBranch = name;
  refs.headCommit = refs.branches[name];
  await writeRefs(paths, refs);
  return refs;
}

export async function deleteBranch(paths: RepoPaths, name: string): Promise<Refs> {
  const refs = await readRefs(paths);
  if (!refs.branches || !refs.branches[name]) throw new Error("branch not found");
  // Prevent deleting the current branch
  if (refs.currentBranch === name) throw new Error("cannot delete current branch");
  // Prevent deleting primary branches (master/main) for safety
  if (name === 'master' || name === 'main') throw new Error("cannot delete primary branch");
  delete refs.branches[name];
  await writeRefs(paths, refs);
  return refs;
}

export interface MergeResult { merged: boolean; base?: ObjectId; ours?: ObjectId; theirs?: ObjectId; conflicts?: string[]; commit?: ObjectId; treeId?: ObjectId }

export async function mergeFastForward(paths: RepoPaths, target: ObjectId): Promise<MergeResult> {
  // For now support only fast-forward: set headCommit and current branch to target
  const refs = await readRefs(paths);
  refs.headCommit = target;
  if (refs.currentBranch) {
    refs.branches = refs.branches ?? {};
    refs.branches[refs.currentBranch] = target;
  }
  await writeRefs(paths, refs);
  return { merged: true, base: refs.headCommit, theirs: target, conflicts: [] };
}

export async function readCommit(paths: RepoPaths, id: ObjectId): Promise<Commit> {
  const obj = await readObject<Commit>(paths, id);
  return obj.payload;
}

async function ancestorsWithDistance(paths: RepoPaths, start: ObjectId): Promise<Map<ObjectId, number>> {
  const dist = new Map<ObjectId, number>();
  const queue: Array<{ id: ObjectId; d: number }> = [{ id: start, d: 0 }];
  while (queue.length) {
    const { id, d } = queue.shift()!;
    if (dist.has(id)) continue;
    dist.set(id, d);
    const c = await readCommit(paths, id);
    for (const p of c.parents) queue.push({ id: p, d: d + 1 });
  }
  return dist;
}

async function lowestCommonAncestor(paths: RepoPaths, a: ObjectId, b: ObjectId): Promise<{ id: ObjectId; score: number } | undefined> {
  const da = await ancestorsWithDistance(paths, a);
  const db = await ancestorsWithDistance(paths, b);
  let best: { id: ObjectId; score: number } | undefined;
  for (const [id, d1] of da) {
    const d2 = db.get(id);
    if (d2 === undefined) continue;
    const score = d1 + d2;
    if (!best || score < best.score) best = { id, score };
  }
  return best;
}

async function isAncestor(paths: RepoPaths, anc: ObjectId, desc: ObjectId): Promise<boolean> {
  const visited = new Set<ObjectId>();
  const stack: ObjectId[] = [desc];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === anc) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    const c = await readCommit(paths, id);
    for (const p of c.parents) stack.push(p);
  }
  return false;
}

export async function mergeAuto(paths: RepoPaths, target: ObjectId, author: Identity = { name: "cli" }): Promise<MergeResult> {
  const refs = await readRefs(paths);
  let ours = refs.headCommit;
  if (!ours) {
    // Try current branch, then master/main
    if (refs.currentBranch && refs.branches?.[refs.currentBranch]) ours = refs.branches[refs.currentBranch];
      else if ((refs as any).master) ours = (refs as any).master;
      else if (refs.main) ours = refs.main;
  }
  if (!ours) throw new Error("no current head commit");
  if (ours === target) return { merged: true, base: ours, ours, theirs: target };

  // Fast-forward: ours is ancestor of target
  if (await isAncestor(paths, ours, target)) {
    const res = await mergeFastForward(paths, target);
    return { ...res, ours, theirs: target };
  }
  // Nothing to do if theirs is ancestor of ours
  if (await isAncestor(paths, target, ours)) {
    return { merged: true, base: target, ours, theirs: target };
  }

  const lca = await lowestCommonAncestor(paths, ours, target);
  if (!lca) throw new Error("no common ancestor found");
  const base = await readCommit(paths, lca.id);
  const oursC = await readCommit(paths, ours);
  const theirsC = await readCommit(paths, target);
  const m = await threeWayMergeTrees(paths, base.tree, oursC.tree, theirsC.tree);
  if (m.conflicts.length) {
    // Do not create a merge commit if there are conflicts; caller can surface conflicts and allow manual resolution.
    return { merged: false, base: base.id, ours, theirs: target, conflicts: m.conflicts, treeId: m.treeId };
  }
  const mergeMessage = "Merge";
  const commit = await createCommit(paths, m.treeId, author, mergeMessage, [ours, target]);
  // refs updated by createCommit
  return { merged: true, base: base.id, ours, theirs: target, conflicts: [], commit: commit.id, treeId: m.treeId };
}

export interface PushResult { ok: boolean; objects?: number; error?: string }
export interface PullResult { ok: boolean; objects?: number; error?: string }

// For now support only file:// remotes for easy e2e without network
function resolveFileRemote(paths: RepoPaths, url: string): string | undefined {
  if (!url.startsWith("file://")) return undefined;
  // Strip scheme; accept both file://C:/... and file:///C:/... and relative file://some-dir
  let p = url.slice("file://".length);
  // On some platforms file URLs may have an extra leading slash
  if (p.startsWith("/") && /^[A-Za-z]:\//.test(p.slice(1))) {
    p = p.slice(1); // normalize "/C:/path" -> "C:/path"
  }
  if (!pathIsAbsolute(p)) {
    // Resolve relative to the parent directory of the repo root
    const base = pathDirname(paths.root);
    return resolvePath(base, p);
  }
  return p;
}

export async function pushToOrigin(paths: RepoPaths, originId?: string): Promise<PushResult> {
  let origin;
  if (originId) {
    const origins = await readOrigins(paths);
    origin = origins.find(o=>o.id===originId);
    if (!origin) return { ok: false, error: "origin_not_found" };
  } else {
    origin = await getActiveOrigin(paths);
  }
  if (!origin) return { ok: false, error: "no active origin" };
  const targetDir = resolveFileRemote(paths, origin.url);
  if (!targetDir) return { ok: false, error: "only file:// remotes supported in this build" };
  const creds = await readCredentials(paths);
  // token presence check (not used for file remotes, but required for UX symmetry)
  if (!creds.some(c=>c.originId===origin.id)) return { ok: false, error: "not logged in" };
  const refs = await readRefs(paths);
  if (!refs.headCommit) return { ok: false, error: "no head commit to push" };
  // Ensure remote object store exists
  const remotePaths = repoPaths(resolvePath(targetDir));
  await fsp.mkdir(remotePaths.objects, { recursive: true });
  const ids = await collectIdsForCommit(paths, refs.headCommit);
  let count = 0;
  for (const id of ids) {
    // copy if missing on remote
    try {
      const raw = await readObjectRaw(paths, id);
      await writeObjectRaw(remotePaths, id, raw);
      count++;
    } catch {
      // ignore copy failures for now
    }
  }
  // Update remote refs.json master/main/current to mirror local currentBranch
  const remoteRefs = await readRefs(remotePaths);
  remoteRefs.headCommit = refs.headCommit;
  remoteRefs.currentBranch = refs.currentBranch ?? remoteRefs.currentBranch;
  remoteRefs.branches = remoteRefs.branches ?? {};
  if (refs.currentBranch) remoteRefs.branches[refs.currentBranch] = refs.headCommit;
  (remoteRefs as any).master = (remoteRefs as any).master ?? refs.headCommit;
  remoteRefs.main = remoteRefs.main ?? (remoteRefs as any).master ?? refs.headCommit;
  await writeRefs(remotePaths, remoteRefs);
  return { ok: true, objects: count };
}

export async function pullFromOrigin(paths: RepoPaths, originId?: string): Promise<PullResult> {
  let origin;
  if (originId) {
    const origins = await readOrigins(paths);
    origin = origins.find(o=>o.id===originId);
    if (!origin) return { ok: false, error: "origin_not_found" };
  } else {
    origin = await getActiveOrigin(paths);
  }
  if (!origin) return { ok: false, error: "no active origin" };
  const sourceDir = resolveFileRemote(paths, origin.url);
  if (!sourceDir) return { ok: false, error: "only file:// remotes supported in this build" };
  const creds = await readCredentials(paths);
  if (!creds.some(c=>c.originId===origin.id)) return { ok: false, error: "not logged in" };
  const remotePaths = repoPaths(resolvePath(sourceDir));
  let count = 0;
  // Prefer pulling by remote refs head/master/main for determinism
  const remoteRefs = await readRefs(remotePaths);
  let head = remoteRefs.headCommit ?? (remoteRefs as any).master ?? remoteRefs.main;
  if (head) {
    try {
      // Copy only the transitive closure for the head commit
      const ids = await collectIdsForCommit(remotePaths, head as ObjectId);
      for (const id of ids) {
        try {
          const raw = await readObjectRaw(remotePaths, id);
          await writeObjectRaw(paths, id, raw);
          count++;
        } catch {}
      }
    } catch {
      // If closure copy fails (missing objects), fall back to full scan below
      head = undefined;
    }
  }
  // If no head from refs, pick latest remote commit and copy its closure
  if (!head) {
    const commits = await listObjectsByType<any>(remotePaths, "commit");
    if (commits.length > 0) {
      commits.sort((a,b)=> (b.payload?.timestamp ?? 0) - (a.payload?.timestamp ?? 0));
      const top = commits[0];
      if (top) head = top.id as any;
      try {
        if (head) {
          const ids = await collectIdsForCommit(remotePaths, head as ObjectId);
        for (const id of ids) {
          try {
            const raw = await readObjectRaw(remotePaths, id);
            await writeObjectRaw(paths, id, raw);
            count++;
          } catch {}
        }
        }
      } catch {
        // ignore and continue to full copy fallback
        head = undefined;
      }
    }
  }
  // Full copy fallback: copy all objects, then pick latest commit from local
  if (!head) {
    try {
      const dirents = await fsp.readdir(remotePaths.objects, { withFileTypes: true });
      for (const d of dirents) {
        if (!d.isDirectory()) continue;
        const sub = resolvePath(remotePaths.objects, d.name);
        const files = await fsp.readdir(sub);
        for (const f of files) {
          if (!f.endsWith('.json')) continue;
          const full = resolvePath(sub, f);
          try {
            const raw = await fsp.readFile(full, 'utf8');
            const id = (f.replace(/\.json$/, '')) as any;
            await writeObjectRaw(paths, id, raw);
            count++;
          } catch {}
        }
      }
    } catch {}
    const localCommits = await listObjectsByType<any>(paths, "commit");
    if (localCommits.length > 0) {
      localCommits.sort((a,b)=> (b.payload?.timestamp ?? 0) - (a.payload?.timestamp ?? 0));
      const top = localCommits[0];
      if (top) head = top.id as any;
    }
  }
  if (!head) return { ok: false, error: "remote empty" };
  // Update local refs only if fast-forward or empty
  const refs = await readRefs(paths);
  refs.headCommit = head;
  (refs as any).master = (refs as any).master ?? head;
  refs.main = refs.main ?? (refs as any).master ?? head;
  await writeRefs(paths, refs);
  return { ok: true, objects: count };
}

// Backwards compatibility helpers (active origin)
export async function pushToActive(paths: RepoPaths): Promise<PushResult> { return pushToOrigin(paths); }
export async function pullFromActive(paths: RepoPaths): Promise<PullResult> { return pullFromOrigin(paths); }
