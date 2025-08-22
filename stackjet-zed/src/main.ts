// Placeholder Zed extension runtime scaffolding.
// Future: integrate with Zed's plugin API once stable (commands, panels, decorations).
// For now, this file documents intended command dispatch bridging to the StackJet CLI.

interface ExecResult { code: number; stdout: string; stderr: string }

async function runCli(args: string[], cwd: string = process.cwd()): Promise<ExecResult> {
  const { spawn } = await import('node:child_process');
  const bin = process.env.AIVC_BIN || 'aivc';
  function spawnCollect(cmd: string, cmdArgs: string[]): Promise<ExecResult> {
    return new Promise<ExecResult>((resolve) => {
      const p = spawn(cmd, cmdArgs, { cwd, stdio: ['ignore','pipe','pipe'] });
      let out = '';
      let err = '';
      p.stdout.on('data', d => out += d.toString());
      p.stderr.on('data', d => err += d.toString());
      p.on('close', code => resolve({ code: code ?? 1, stdout: out, stderr: err }));
    });
  }
  // Detect repo style: legacy (.stackjet) vs new (.aivc)
  const fs = await import('node:fs');
  const pathMod = await import('node:path');
  const hasStackjet = fs.existsSync(pathMod.join(cwd, '.stackjet'));
  const hasAivc = fs.existsSync(pathMod.join(cwd, '.aivc'));
  // If legacy style, prefer bun run variant unconditionally
  if (hasStackjet && !hasAivc) {
    return await spawnCollect('bun', ['run','src/stackjet/cli.ts', ...args]);
  }
  // Otherwise attempt direct binary first
  let r = await spawnCollect(bin, args);
  if (r.code !== 0 && /ENOENT|not recognized|not found/i.test(r.stderr)) {
    r = await spawnCollect('bun', ['run','src/stackjet/cli.ts', ...args]);
  }
  return r;
}

export async function stackjetStatus(root?: string) {
  const r = await runCli(['status','--json'], root);
  if (r.code !== 0) throw new Error('status failed: ' + r.stderr);
  return JSON.parse(r.stdout);
}

export async function stackjetCommit(message: string, root?: string) {
  const snap = await runCli(['snapshot','--json'], root);
  const tree = JSON.parse(snap.stdout).tree;
  const commit = await runCli(['commit','--tree', tree, '--message', message], root);
  if (commit.code !== 0) throw new Error('commit failed: ' + commit.stderr);
  return JSON.parse(commit.stdout);
}

export async function stackjetSnapshot(root?: string): Promise<string> {
  const snap = await runCli(['snapshot','--json'], root);
  if (snap.code !== 0) throw new Error('snapshot failed: ' + snap.stderr);
  return JSON.parse(snap.stdout).tree;
}

export async function stackjetShow(path: string, mode: 'base'|'current'='current', root?: string) {
  const r = await runCli(['show','--path', path, '--mode', mode, '--json'], root);
  if (r.code !== 0) throw new Error('show failed: ' + r.stderr);
  return JSON.parse(r.stdout);
}

export interface StackJetHunk { aStart:number; aLines:number; bStart:number; bLines:number; lines:string[] }
export interface StackJetSingleFileDiff { path:string; kind:'add'|'delete'|'modify'|'equal'; hunks?: StackJetHunk[]; context?: number; binary?: boolean }

export async function stackjetDiffSingleFile(args: { a: string; b: string; path: string; context?: number; root?: string }): Promise<StackJetSingleFileDiff> {
  const { a, b, path, context, root } = args;
  const cliArgs = ['diff','--a', a,'--b', b,'--path', path,'--json'];
  if (typeof context === 'number' && context >=0) cliArgs.splice(cliArgs.length-1,0,'--context', String(context));
  const r = await runCli(cliArgs, root);
  if (r.code !== 0) throw new Error('diff failed: ' + r.stderr);
  return JSON.parse(r.stdout);
}

export async function stackjetAIReview(root?: string) {
  const r = await runCli(['ai','review','--json'], root);
  if (r.code !== 0) throw new Error('ai review failed: ' + r.stderr);
  return r.stdout.trim();
}

export async function stackjetPush(root?: string) {
  const r = await runCli(['remote','push','--json'], root);
  if (r.code !== 0) throw new Error('push failed: ' + r.stderr);
  return JSON.parse(r.stdout);
}

export async function stackjetPull(root?: string) {
  const r = await runCli(['remote','pull','--json'], root);
  if (r.code !== 0) throw new Error('pull failed: ' + r.stderr);
  return JSON.parse(r.stdout);
}

// (dev usage removed for build simplicity)
