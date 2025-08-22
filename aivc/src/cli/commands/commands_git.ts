import type { CLIContext } from '../cli_util';
import { repoPaths, writeBlob, writeTree, writeRefs, readRefs } from '../../store';
import { createCommit } from '../../repo';
import { join } from 'node:path';
import { promises as fsp } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const pExec = promisify(execFile);

interface GitCommitLite {
  hash: string;
  parent?: string;
  authorName: string;
  authorEmail: string;
  authorTime: string; // ISO
  message: string;
}

async function gitAvailable(cwd: string): Promise<boolean> { try { await pExec('git', ['--version'], { cwd }); return true; } catch { return false; } }

async function listGitCommits(cwd: string, max?: number): Promise<GitCommitLite[]> {
  // Format: hash%x00parent%x00authorName%x00authorEmail%x00authorDateISO%x00subject\nbody
  const pretty = ['%H','%P','%an','%ae','%aI','%B'].join('%x00');
  const args = ['log','--reverse',`--pretty=${pretty}`];
  if (max) args.push(`-${max}`);
  const { stdout } = await pExec('git', args, { cwd, maxBuffer: 10*1024*1024 });
  const lines = stdout.split('\ncommit ').join('\n').trim().split('\n');
  const commits: GitCommitLite[] = [];
  for (const raw of lines) {
    if (!raw) continue;
    const parts = raw.split('\u0000');
    if (parts.length < 6) continue;
    const [hash, parentStr, authorName, authorEmail, authorTime, messageRaw] = parts;
    const message = messageRaw.trimEnd();
    const parent = parentStr.split(' ')[0] || undefined; // only first parent for now
    commits.push({ hash, parent, authorName, authorEmail, authorTime, message });
  }
  return commits;
}

async function materializeGitTree(cwd: string, commitHash: string): Promise<Record<string, Buffer>> {
  // Use git archive to get a tar stream of the tree; fallback to ls-files and show
  // Simpler: list files with git ls-tree -r --name-only <commit>
  const { stdout } = await pExec('git', ['ls-tree','-r','--name-only',commitHash], { cwd });
  const files = stdout.split('\n').filter(Boolean);
  const out: Record<string, Buffer> = {};
  for (const f of files) {
    // Skip .git directory implicitly; we are enumerating tracked files only
    try {
      const { stdout: data } = await pExec('git', ['show', `${commitHash}:${f}`], { cwd, maxBuffer: 5*1024*1024 });
      out[f] = Buffer.from(data, 'utf8');
    } catch {}
  }
  return out;
}

async function writeStackJetTreeFromFiles(root: string, files: Record<string, Buffer>) {
  const paths = repoPaths(root);
  // Build tree with minimal helper (iteratively building directory structure)
  interface NodeDir { type: 'tree'; children: Map<string, Node>; }
  interface NodeBlob { type: 'blob'; content: Buffer; }
  type Node = NodeDir | NodeBlob;
  const rootNode: NodeDir = { type: 'tree', children: new Map() };
  for (const [p, buf] of Object.entries(files)) {
    const parts = p.split('/');
    let cur: NodeDir = rootNode;
    for (let i=0;i<parts.length;i++) {
      const part = parts[i];
      if (i === parts.length - 1) {
        cur.children.set(part, { type: 'blob', content: buf });
      } else {
        let next = cur.children.get(part) as NodeDir | undefined;
        if (!next || next.type !== 'tree') { next = { type: 'tree', children: new Map() }; cur.children.set(part, next); }
        cur = next;
      }
    }
  }
  async function writeNode(n: Node): Promise<string> {
    if (n.type === 'blob') {
      const blob = await writeBlob(paths, n.content);
      return blob.id;
    }
    const entries: any[] = [];
    for (const [name, child] of n.children) {
      const id = await writeNode(child as any);
      entries.push({ name, type: child.type === 'tree' ? 'tree' : 'blob', id });
    }
    const tree = await writeTree(paths, entries);
    return tree.id;
  }
  return writeNode(rootNode);
}

export async function handleGit(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd !== 'git') return false;
  const sub = ctx.args[0];
  if (sub !== 'migrate') return false;
  const root = ctx.getCwd();
  if (!(await gitAvailable(root))) { ctx.print({ error: 'git_not_found' }); ctx.setExit(2); return true; }
  // Ensure .stackjet initialized
  const paths = repoPaths(root);
  try { await fsp.access(join(root, '.stackjet')); } catch { ctx.print({ error: 'not_stackjet_repo', hint: 'run stackjet init first' }); ctx.setExit(2); return true; }
  const max = ctx.getFlag('max');
  const limit = max ? Number(max) : undefined;
  const commits = await listGitCommits(root, limit);
  if (!commits.length) { ctx.print({ ok: true, migrated: 0 }); return true; }
  // Map old git hash to new stackjet commit id
  const refs = await readRefs(paths); // to get existing head for potential dedupe
  const existingHead = refs.headCommit;
  const mapping = new Map<string,string>();
  let migrated = 0;
  for (const gc of commits) {
    const files = await materializeGitTree(root, gc.hash);
    const treeId = await writeStackJetTreeFromFiles(root, files);
    // Parents: only first parent supported; if parent exists in mapping, link it; else none
    const parentNew = gc.parent ? mapping.get(gc.parent) : undefined;
    const author = { name: gc.authorName, email: gc.authorEmail } as any;
    const parents = parentNew ? [parentNew] : [];
    const commit = await createCommit(paths, treeId as any, author, gc.message, parents as any);
    mapping.set(gc.hash, commit.id as any);
    migrated++;
  }
  // Update refs: set headCommit and current branch to last migrated
  if (migrated) {
    const last = mapping.get(commits[commits.length - 1].hash)!;
    const newRefs = await readRefs(paths);
    newRefs.headCommit = last as any;
    if (newRefs.currentBranch) {
      newRefs.branches = newRefs.branches || {}; newRefs.branches[newRefs.currentBranch] = last as any;
    }
    await writeRefs(paths, newRefs);
  }
  ctx.print({ ok: true, migrated, head: migrated ? mapping.get(commits[commits.length - 1].hash) : existingHead });
  return true;
}
