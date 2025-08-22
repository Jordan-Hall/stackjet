import { spawn } from "node:child_process";
import { join } from "node:path";
import { verifyPat } from "@/lib/auth";
import { currentUser as currentUserFromCookie } from "@/lib/auth";
import { existsSync, mkdirSync } from "node:fs";
import { dataDirPathForDebug, findOrgBySlug, findRepoByOwnerAndName, getUserByUsername } from "@/lib/store";

function resolveCliPath() {
  const env = (globalThis as any).process?.env ?? {};
  const override = env.STACKJET_CLI_PATH as string | undefined;
  if (override && override.length > 0) return override;
  // Default: sibling monorepo folder ../aivc/src/stackjet/cli.ts
  const cwd = (globalThis as any).process?.cwd?.() ?? process.cwd();
  return join(cwd, "..", "aivc", "src", "stackjet", "cli.ts");
}

export async function runStackJet(args: string[], opts?: { cwd?: string }) {
  // Run the monorepo StackJet CLI with --json and return parsed stdout
  const cli = resolveCliPath();
  const cwd = opts?.cwd ?? ((globalThis as any).process?.cwd?.() ?? process.cwd());
  return await new Promise((resolve) => {
    let settled = false;
    const done = (v: any) => { if (!settled) { settled = true; resolve(v); } };
    const proc = spawn("bun", [cli, ...args, "--json"], {
      cwd,
      env: (globalThis as any).process?.env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    proc.stdout?.on("data", (d) => (out += d.toString()));
    proc.stderr?.on("data", (d) => (err += d.toString()));
    proc.on("error", (e) => {
      done({ ok: false, error: (e as any)?.message || "spawn_error", stderr: err });
    });
    proc.on("close", () => {
      try {
        done(JSON.parse(out.trim() || "null"));
      } catch {
        done({ ok: false, error: "invalid json", raw: out, stderr: err });
      }
    });
  });
}

// Derive an isolated workspace folder on disk per owner/name so we can run the CLI
export function ensureRepoWorkspace(owner: string, name: string): string {
  const base = dataDirPathForDebug();
  const dir = join(base, "repos", owner, name);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveRepoByOwnerSlug(owner: string, name: string) {
  const u = getUserByUsername(owner) || findOrgBySlug(owner);
  if (!u) return null;
  const owner_type = 'username' in u ? 'user' : 'org';
  const owner_id = (u as any).id as number;
  const repo = findRepoByOwnerAndName(owner_type as any, owner_id, name);
  if (!repo) return null;
  return { owner_type: owner_type as 'user'|'org', owner_id, repo };
}

export async function ensureRepoInitialized(cwd: string) {
  // Initialize a StackJet repo if not already present
  const metaDir = join(cwd, ".stackjet", "meta");
  const objDir = join(cwd, ".stackjet", "objects");
  if (!existsSync(metaDir) || !existsSync(objDir)) {
    await runStackJet(["init"], { cwd });
  }
}

export function currentUserFromRequest(req: Request) {
  const auth = req.headers.get('authorization') || req.headers.get('Authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    const res = verifyPat(token);
    if (res && res.user) return res.user;
  }
  // fallback to session cookie
  return currentUserFromCookie();
}
