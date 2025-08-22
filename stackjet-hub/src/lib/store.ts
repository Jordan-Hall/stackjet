import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';

export type User = {
  id: number;
  email: string;
  username: string;
  name?: string | null;
  password_hash: string;
  created_at: string;
  updated_at: string;
  email_verified: boolean;
  totp_secret?: string | null;
};

export type Session = {
  id: string;
  user_id: number;
  created_at: string;
  expires_at: string;
};

export type PAT = {
  id: number;
  user_id: number;
  name: string;
  token_prefix: string;
  token_hash: string;
  scopes: string;
  created_at: string;
  last_used_at?: string | null;
  expires_at?: string | null;
};

export type Org = {
  id: number;
  slug: string;
  name: string;
  created_at: string;
};

export type Membership = {
  org_id: number;
  user_id: number;
  role: 'owner' | 'admin' | 'member';
  created_at: string;
};

export type Repo = {
  id: number;
  owner_type: 'user' | 'org';
  owner_id: number;
  name: string;
  visibility: 'public' | 'private' | 'internal';
  created_at: string;
};

export type SSHKey = {
  id: number;
  user_id: number;
  name: string;
  public_key: string;
  fingerprint: string;
  created_at: string;
};

type DB = {
  seq: Record<string, number>;
  users: User[];
  sessions: Session[];
  personal_access_tokens: PAT[];
  orgs: Org[];
  memberships: Membership[];
  repos: Repo[];
  ssh_keys: SSHKey[];
  repo_collaborators: { repo_id: number; user_id: number; role: 'admin' | 'write' | 'read'; created_at: string }[];
  branch_rules: { id: number; repo_id: number; pattern: string; allowed_roles: ('owner' | 'admin' | 'write')[]; created_at: string }[];
  email_verification: { token: string; user_id: number; email: string; created_at: string; expires_at: string }[];
  password_reset: { token: string; user_id: number; created_at: string; expires_at: string }[];
  totp_pending: { user_id: number; secret: string; created_at: string; expires_at: string }[];
  totp_recovery: { user_id: number; code_hash: string; used_at?: string | null }[];
  pull_requests: PullRequest[];
  pipelines: Pipeline[];
  pipeline_runs: PipelineRun[];
  repo_secrets: RepoSecret[];
};

export type PullRequest = {
  id: number;
  repo_id: number;
  source_branch: string;
  target_branch: string;
  title: string;
  description: string;
  status: 'open' | 'merged' | 'closed';
  created_by: number;
  created_at: string;
  updated_at: string;
  merged_at?: string | null;
  closed_at?: string | null;
  head_snapshot?: string | null; // snapshot hash for source at creation (optional)
  base_snapshot?: string | null; // snapshot hash for target at creation (optional)
  diff_summary?: string | null; // textual diff (unified/hunked) limited size
  // Enhanced merge metadata
  base_commit?: string | null; // commit id of target branch at PR creation
  head_commit?: string | null; // commit id of source branch at PR creation
  merge_commit?: string | null; // commit id produced by merge (if merged)
  conflicts?: string[] | null; // list of conflicted file paths from last merge attempt
  mergeable?: boolean | null; // cached flag from last evaluation (true = clean merge possible)
};

// Pipelines
export type Pipeline = {
  id: number;
  repo_id: number;
  name: string;
  triggers: string[]; // e.g. ["pull_request","push","manual"]
  config: any; // raw parsed config (steps etc.)
  created_at: string;
};

export type PipelineRunStep = {
  name: string;
  command: string;
  status: 'queued' | 'running' | 'success' | 'failed' | 'skipped' | 'canceled';
  output?: string;
  exit_code?: number; // captured process exit code (0 = success)
  started_at?: string;
  finished_at?: string;
  timeout_ms?: number; // optional enforced timeout
};

export type PipelineRun = {
  id: number;
  pipeline_id: number;
  repo_id: number;
  event: string; // trigger event
  status: 'queued' | 'running' | 'success' | 'failed' | 'canceled';
  steps: PipelineRunStep[];
  commit?: string | null;
  created_at: string;
  started_at?: string;
  finished_at?: string;
};

// Secrets
export type RepoSecret = {
  id: number;
  repo_id: number;
  key: string; // normalized upper snake
  value_hash: string; // hash for uniqueness / integrity
  value_enc?: string; // base64 encoded plaintext (lightweight storage; NOT encrypted)
  rotated_at?: string | null; // timestamp when last rotated (null if never)
  created_at: string;
};

function getDataDir() {
  const override = process.env.STACKJET_HUB_DATA_DIR;
  if (override && override.length > 0) return override;
  const isWin = process.platform === 'win32';
  if (isWin) {
    const base = process.env.LOCALAPPDATA || process.env.APPDATA || join(process.env.USERPROFILE || process.cwd(), 'AppData', 'Local');
    return join(base, 'StackJet', 'Hub');
  }
  const xdg = process.env.XDG_DATA_HOME || join(process.env.HOME || process.cwd(), '.local', 'share');
  return join(xdg, 'stackjet-hub');
}

const dataDir = getDataDir();
const dbFile = join(dataDir, 'db.json');

function emptyDb(): DB {
  return {
    seq: {},
    users: [],
    sessions: [],
    personal_access_tokens: [],
    orgs: [],
    memberships: [],
    repos: [],
    ssh_keys: [],
  repo_collaborators: [],
  branch_rules: [],
    email_verification: [],
    password_reset: [],
  totp_pending: [],
  totp_recovery: [],
  pull_requests: [],
  pipelines: [],
  pipeline_runs: [],
  repo_secrets: [],
  };
}

let cached: DB | null = null;
let saving = Promise.resolve();

export function nowIso() { return new Date().toISOString(); }
export function newId(prefix = '') { return prefix + randomBytes(16).toString('hex'); }
export function sha256Hex(input: string) { return createHash('sha256').update(input).digest('hex'); }

// Debug helper: expose current data dir path for diagnostics
export function dataDirPathForDebug() { return dataDir; }

export function load(): DB {
  if (cached) return cached;
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
  // migrate from legacy local .data folder if present
  try {
    const legacyDir = join(process.cwd(), '.data');
    const legacyFile = join(legacyDir, 'db.json');
    if (existsSync(legacyFile) && !existsSync(dbFile)) {
      try {
        mkdirSync(dataDir, { recursive: true });
        renameSync(legacyFile, dbFile);
      } catch {
        // copy fallback
        const data = readFileSync(legacyFile, 'utf8');
        writeFileSync(dbFile, data, 'utf8');
      }
    }
  } catch {}
  if (!existsSync(dbFile)) {
    cached = emptyDb();
    persist();
    return cached;
  }
  try {
    const data = JSON.parse(readFileSync(dbFile, 'utf8')) as DB;
    cached = { ...emptyDb(), ...data };
  } catch {
    cached = emptyDb();
  }
  return cached;
}

function persist() {
  const snapshot = JSON.stringify(cached ?? emptyDb());
  // queue writes to avoid races
  saving = saving.then(() => new Promise<void>((resolve) => {
    writeFileSync(dbFile, snapshot, 'utf8');
    resolve();
  }));
}

function nextId(table: keyof DB): number {
  const db = load();
  const cur = db.seq[table as string] ?? 0;
  const n = cur + 1;
  db.seq[table as string] = n;
  return n;
}

// Password helpers (scrypt)
export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const N = 2 ** 15, r = 8, p = 1, dkLen = 64;
  // Specify a higher memory limit to avoid ERR_CRYPTO_INVALID_SCRYPT_PARAMS on some Node builds
  const dk = scryptSync(password, new Uint8Array(salt), dkLen, { N, r, p, maxmem: 256 * 1024 * 1024 }) as unknown as Buffer;
  return `scrypt:N=${N},r=${r},p=${p},dk=${dkLen}:${salt.toString('hex')}:${(dk as Buffer).toString('hex')}`;
}

export function verifyPassword(password: string, stored: string) {
  if (!stored.startsWith('scrypt:')) return false;
  const [, params, saltHex, hashHex] = stored.split(':');
  const parsed: Record<string, string> = Object.fromEntries(params.split(',').map(kv => kv.split('=')));
  const N = parseInt(parsed.N), r = parseInt(parsed.r), p = parseInt(parsed.p), dk = parseInt(parsed.dk);
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, new Uint8Array(salt), dk, { N, r, p, maxmem: 256 * 1024 * 1024 }) as unknown as Buffer;
  return timingSafeEqual(new Uint8Array(actual), new Uint8Array(expected));
}

// Users
export function insertUser(email: string, username: string, name: string | null, password_hash: string) {
  const db = load();
  email = email.toLowerCase(); username = username.toLowerCase();
  if (db.users.some(u => u.email === email || u.username === username)) throw new Error('UNIQUE users');
  const now = nowIso();
  const user: User = { id: nextId('users'), email, username, name, password_hash, email_verified: false, created_at: now, updated_at: now };
  db.users.push(user); persist();
  return user.id;
}
export function findUserByEmailOrUsername(id: string) {
  const db = load();
  id = id.toLowerCase();
  return db.users.find(u => u.email === id || u.username === id) || null;
}
export function getUserById(id: number) { return load().users.find(u => u.id === id) || null; }
export function getUserByUsername(username: string) { return load().users.find(u => u.username === username.toLowerCase()) || null; }

// Sessions
export function insertSession(user_id: number) {
  const db = load();
  const id = newId('sess_');
  const created_at = nowIso();
  const expires_at = new Date(Date.now() + 30 * 86400_000).toISOString();
  db.sessions.push({ id, user_id, created_at, expires_at });
  persist();
  return id;
}
export function deleteSession(id: string) {
  const db = load();
  const i = db.sessions.findIndex(s => s.id === id);
  if (i >= 0) { db.sessions.splice(i, 1); persist(); }
}
export function getUserForSession(id: string) {
  const db = load();
  const s = db.sessions.find(s => s.id === id && s.expires_at > nowIso());
  if (!s) return null;
  return getUserById(s.user_id);
}

// PATs
export function insertPat(user_id: number, name: string, scopes: string, daysValid = 365) {
  const db = load();
  const raw = 'sjp_' + randomBytes(24).toString('base64url');
  const token_prefix = raw.slice(0, 8);
  const token_hash = sha256Hex(raw);
  const created_at = nowIso();
  const expires_at = new Date(Date.now() + daysValid * 86400_000).toISOString();
  const id = nextId('personal_access_tokens');
  db.personal_access_tokens.push({ id, user_id, name, token_prefix, token_hash, scopes, created_at, expires_at });
  persist();
  return { token: raw, prefix: token_prefix };
}
export function listPats(user_id: number) {
  return load().personal_access_tokens
    .filter(t => t.user_id === user_id)
    .map(({ id, name, token_prefix, scopes, created_at, last_used_at, expires_at }) => ({ id, name, token_prefix, scopes, created_at, last_used_at, expires_at }))
    .sort((a, b) => b.id - a.id);
}
export function deletePat(user_id: number, id: number) {
  const db = load();
  const i = db.personal_access_tokens.findIndex(t => t.user_id === user_id && t.id === id);
  if (i >= 0) { db.personal_access_tokens.splice(i, 1); persist(); }
}
export function findPat(pat: string) {
  const hash = sha256Hex(pat);
  const t = load().personal_access_tokens.find(x => x.token_hash === hash && (!x.expires_at || x.expires_at > nowIso()));
  if (!t) return null;
  return { token: t, user: getUserById(t.user_id) };
}

// SSH Keys
export function listSshKeys(user_id: number) {
  return load().ssh_keys.filter(k => k.user_id === user_id).sort((a, b) => b.id - a.id);
}
export function insertSshKey(user_id: number, name: string, public_key: string, fingerprint: string) {
  const db = load();
  if (db.ssh_keys.some(k => k.user_id === user_id && k.fingerprint === fingerprint)) throw new Error('UNIQUE ssh_keys');
  db.ssh_keys.push({ id: nextId('ssh_keys'), user_id, name, public_key, fingerprint, created_at: nowIso() });
  persist();
}
export function deleteSshKey(user_id: number, id: number) {
  const db = load();
  const i = db.ssh_keys.findIndex(k => k.user_id === user_id && k.id === id);
  if (i >= 0) { db.ssh_keys.splice(i, 1); persist(); }
}

// Orgs
export function createOrg(slug: string, name: string, owner_user_id: number) {
  const db = load();
  slug = slug.toLowerCase();
  if (db.orgs.some(o => o.slug === slug)) throw new Error('UNIQUE orgs');
  const created_at = nowIso();
  const id = nextId('orgs');
  db.orgs.push({ id, slug, name, created_at });
  db.memberships.push({ org_id: id, user_id: owner_user_id, role: 'owner', created_at });
  persist();
  return id;
}
export function listUserOrgs(user_id: number) {
  const db = load();
  return db.memberships.filter(m => m.user_id === user_id).map(m => {
    const o = db.orgs.find(o => o.id === m.org_id)!;
    return { id: o.id, slug: o.slug, name: o.name, role: m.role };
  }).sort((a, b) => a.slug.localeCompare(b.slug));
}
export function findOrgBySlug(slug: string) { return load().orgs.find(o => o.slug === slug.toLowerCase()) || null; }
export function getOrgById(id: number) { return load().orgs.find(o => o.id === id) || null; }

export function listOrgMembers(org_id: number) {
  const db = load();
  return db.memberships
    .filter(m => m.org_id === org_id)
    .map(m => {
      const u = getUserById(m.user_id)!;
      return { user_id: m.user_id, username: u?.username, name: u?.name, role: m.role, created_at: m.created_at };
    })
    .sort((a, b) => a.username.localeCompare(b.username));
}

export function getUserOrgRole(user_id: number, org_id: number): Membership['role'] | null {
  const m = load().memberships.find(m => m.org_id === org_id && m.user_id === user_id);
  return m?.role ?? null;
}

export function setOrgMemberRole(org_id: number, user_id: number, role: Membership['role']) {
  const db = load();
  const m = db.memberships.find(m => m.org_id === org_id && m.user_id === user_id);
  // prevent removing last owner via role change
  if (m && m.role === 'owner' && role !== 'owner') {
    const owners = db.memberships.filter(x => x.org_id === org_id && x.role === 'owner');
    if (owners.length <= 1) throw new Error('last_owner');
  }
  if (m) {
    m.role = role;
  } else {
    db.memberships.push({ org_id, user_id, role, created_at: nowIso() });
  }
  persist();
}

export function removeOrgMember(org_id: number, user_id: number) {
  const db = load();
  const m = db.memberships.find(x => x.org_id === org_id && x.user_id === user_id);
  if (!m) return;
  if (m.role === 'owner') {
    const owners = db.memberships.filter(x => x.org_id === org_id && x.role === 'owner');
    if (owners.length <= 1) throw new Error('last_owner');
  }
  const i = db.memberships.findIndex(x => x.org_id === org_id && x.user_id === user_id);
  if (i >= 0) { db.memberships.splice(i, 1); persist(); }
}

// Repos
export function createRepo(owner_type: 'user' | 'org', owner_id: number, name: string, visibility: Repo['visibility'] = 'private') {
  const db = load();
  name = name.toLowerCase();
  if (db.repos.some(r => r.owner_type === owner_type && r.owner_id === owner_id && r.name === name)) throw new Error('UNIQUE repos');
  const repo: Repo = { id: nextId('repos'), owner_type, owner_id, name, visibility, created_at: nowIso() };
  db.repos.push(repo);
  persist();
  return repo.id;
}
export function findRepoByOwnerAndName(owner_type: 'user' | 'org', owner_id: number, name: string) {
  name = name.toLowerCase();
  return load().repos.find(r => r.owner_type === owner_type && r.owner_id === owner_id && r.name === name) || null;
}
export function listReposForUser(user_id: number) {
  const db = load();
  const orgIds = db.memberships.filter(m => m.user_id === user_id).map(m => m.org_id);
  return db.repos.filter(r =>
    (r.owner_type === 'user' && r.owner_id === user_id) ||
    (r.owner_type === 'org' && orgIds.includes(r.owner_id)) ||
    r.visibility === 'public'
  ).map(r => ({
    id: r.id,
    owner_type: r.owner_type,
    owner_id: r.owner_id,
    name: r.name,
    visibility: r.visibility,
    owner_slug: r.owner_type === 'user' ? (getUserById(r.owner_id)?.username ?? 'unknown') : (getOrgById(r.owner_id)?.slug ?? 'unknown'),
  }));
}

// Collaborators
export function listCollaborators(repo_id: number) {
  return load().repo_collaborators.filter(c => c.repo_id === repo_id);
}
export function upsertCollaborator(repo_id: number, user_id: number, role: 'admin' | 'write' | 'read') {
  const db = load();
  const existing = db.repo_collaborators.find(c => c.repo_id === repo_id && c.user_id === user_id);
  if (existing) {
    existing.role = role;
  } else {
    db.repo_collaborators.push({ repo_id, user_id, role, created_at: nowIso() });
  }
  persist();
}
export function removeCollaborator(repo_id: number, user_id: number) {
  const db = load();
  const i = db.repo_collaborators.findIndex(c => c.repo_id === repo_id && c.user_id === user_id);
  if (i >= 0) { db.repo_collaborators.splice(i, 1); persist(); }
}

// Branch rules
export function listBranchRules(repo_id: number) {
  return load().branch_rules.filter(b => b.repo_id === repo_id);
}
export function addBranchRule(repo_id: number, pattern: string, allowed_roles: ('owner' | 'admin' | 'write')[]) {
  const db = load();
  const id = nextId('branch_rules');
  db.branch_rules.push({ id, repo_id, pattern, allowed_roles, created_at: nowIso() });
  persist();
  return id;
}
export function deleteBranchRule(repo_id: number, id: number) {
  const db = load();
  const i = db.branch_rules.findIndex(b => b.repo_id === repo_id && b.id === id);
  if (i >= 0) { db.branch_rules.splice(i, 1); persist(); }
}

// Pull Requests
export function listPullRequests(repo_id: number) {
  return load().pull_requests.filter(pr => pr.repo_id === repo_id).sort((a,b)=> b.id - a.id);
}
export function getPullRequest(repo_id: number, id: number) {
  return load().pull_requests.find(pr => pr.repo_id === repo_id && pr.id === id) || null;
}
export function createPullRequest(repo_id: number, created_by: number, source_branch: string, target_branch: string, title: string, description: string, diff_summary?: string | null, head_snapshot?: string | null, base_snapshot?: string | null) {
  const db = load();
  const id = nextId('pull_requests');
  const now = nowIso();
  const pr: PullRequest = { id, repo_id, source_branch, target_branch, title, description, status: 'open', created_by, created_at: now, updated_at: now, diff_summary: diff_summary || null, head_snapshot: head_snapshot || null, base_snapshot: base_snapshot || null, base_commit: null, head_commit: null, merge_commit: null, conflicts: null, mergeable: null };
  db.pull_requests.push(pr);
  persist();
  triggerPrWebhookSafe(pr, 'created');
  return pr;
}
export function mergePullRequest(repo_id: number, id: number, merge_commit?: string | null, conflicts?: string[] | null) {
  const db = load();
  const pr = db.pull_requests.find(p => p.repo_id === repo_id && p.id === id);
  if (!pr) throw new Error('pr_not_found');
  if (pr.status !== 'open') throw new Error('pr_not_open');
  if (conflicts && conflicts.length) {
    // record conflicts but keep PR open
    pr.conflicts = conflicts.slice(0, 500); // cap
    pr.mergeable = false;
    pr.updated_at = nowIso();
  } else {
    pr.status = 'merged';
    pr.merged_at = nowIso();
    pr.updated_at = pr.merged_at;
    pr.merge_commit = merge_commit || null;
    pr.mergeable = true;
    pr.conflicts = null;
  }
  persist();
  triggerPrWebhookSafe(pr, pr.status === 'merged' ? 'merged' : 'conflicts');
  return pr;
}
export function closePullRequest(repo_id: number, id: number) {
  const db = load();
  const pr = db.pull_requests.find(p => p.repo_id === repo_id && p.id === id);
  if (!pr) throw new Error('pr_not_found');
  if (pr.status !== 'open') throw new Error('pr_not_open');
  pr.status = 'closed';
  pr.closed_at = nowIso();
  pr.updated_at = pr.closed_at;
  persist();
  triggerPrWebhookSafe(pr, 'closed');
  return pr;
}

export function patchPullRequest(repo_id: number, id: number, patch: Partial<PullRequest>) {
  const db = load();
  const pr = db.pull_requests.find(p => p.repo_id === repo_id && p.id === id);
  if (!pr) throw new Error('pr_not_found');
  Object.assign(pr, patch);
  pr.updated_at = nowIso();
  persist();
  return pr;
}

// Webhook helper (non-blocking)
async function triggerPrWebhook(pr: PullRequest, event: string) {
  const url = process.env.STACKJET_HUB_PR_WEBHOOK;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-stackjet-event': `pr.${event}` },
      body: JSON.stringify({ event: `pr.${event}`, pr })
    });
  } catch {}
}
function triggerPrWebhookSafe(pr: PullRequest, event: string) { triggerPrWebhook(pr, event); }

function branchMatches(pattern: string, branch: string) {
  // very simple glob: '*' matches any sequence
  if (pattern === '*') return true;
  const esc = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  const re = new RegExp('^' + esc + '$');
  return re.test(branch);
}

// Pipelines CRUD
export function listPipelines(repo_id: number) {
  return load().pipelines.filter(p => p.repo_id === repo_id).sort((a,b)=> a.id - b.id);
}
export function getPipeline(repo_id: number, id: number) {
  return load().pipelines.find(p => p.repo_id === repo_id && p.id === id) || null;
}
export function createPipeline(repo_id: number, name: string, triggers: string[], config: any) {
  const db = load();
  const id = nextId('pipelines');
  const pipe: Pipeline = { id, repo_id, name, triggers: triggers.map(t=>t.toLowerCase()), config, created_at: nowIso() };
  db.pipelines.push(pipe); persist();
  return pipe;
}
export function createPipelineRun(pipeline_id: number, repo_id: number, event: string, steps: { name: string; command: string }[], commit?: string | null) {
  const db = load();
  const id = nextId('pipeline_runs');
  const run: PipelineRun = { id, pipeline_id, repo_id, event, status: 'queued', steps: steps.map(s=>({ name: s.name, command: s.command, status: 'queued' })), commit: commit || null, created_at: nowIso() };
  db.pipeline_runs.push(run); persist();
  return run;
}
export function updatePipelineRun(run: PipelineRun) { persist(); return run; }
export function listPipelineRuns(repo_id: number, pipeline_id: number) {
  return load().pipeline_runs.filter(r => r.repo_id === repo_id && r.pipeline_id === pipeline_id).sort((a,b)=> b.id - a.id);
}
export function getPipelineRun(repo_id: number, pipeline_id: number, id: number) {
  return load().pipeline_runs.find(r => r.repo_id === repo_id && r.pipeline_id === pipeline_id && r.id === id) || null;
}

// Simple in-process executor
export async function executePipelineRun(runId: number, workspace: string) {
  const db = load();
  const run = db.pipeline_runs.find(r => r.id === runId);
  if (!run) return;
  if (run.status !== 'queued') return;
  run.status = 'running'; run.started_at = nowIso(); updatePipelineRun(run);
  const runState: { status: 'queued'|'running'|'success'|'failed'|'canceled'|string } = { status: 'running' };
  const defaultTimeout = parseInt(process.env.STACKJET_PIPELINE_STEP_TIMEOUT_MS || '900000', 10); // 15m default
  // Prepare secrets for environment & masking
  const allSecretEnv = getSecretEnv(run.repo_id);
  const allSecretValues = Object.values(allSecretEnv).filter(v=>v).sort((a,b)=> b.length - a.length);
  // Per-step secret allowlist (pipeline.config.secrets?: { stepName: string; keys: string[] }[])
  const pipeline = db.pipelines.find(p => p.id === run.pipeline_id);
  const allowConfig: { stepName: string; keys: string[] }[] = Array.isArray(pipeline?.config?.secrets) ? pipeline!.config.secrets : [];
  const allowMap = new Map<string, Set<string>>();
  for (const entry of allowConfig) {
    if (!entry) continue;
    const name = String(entry.stepName || '').trim();
    if (!name) continue;
    const ks = new Set<string>();
    for (const k of Array.isArray(entry.keys) ? entry.keys : []) ks.add(String(k).toUpperCase());
    allowMap.set(name, ks);
  }
  // Build combined masking regex list (chunk pattern to avoid exceeding engine limits)
  function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  const maskRegexes: RegExp[] = [];
  if (allSecretValues.length) {
    const parts: string[] = [];
    let acc = 0;
    for (const val of allSecretValues) {
      const esc = escapeRe(val);
      if (acc + esc.length > 20000 && parts.length) { maskRegexes.push(new RegExp(parts.join('|'), 'g')); parts.length = 0; acc = 0; }
      parts.push(esc); acc += esc.length + 1;
    }
    if (parts.length) maskRegexes.push(new RegExp(parts.join('|'), 'g'));
  }
  for (const step of run.steps) {
    step.status = 'running'; step.started_at = nowIso(); updatePipelineRun(run);
    try {
  if ((run.status as any) === 'canceled') { runState.status = 'canceled'; step.status = 'canceled'; updatePipelineRun(run); break; }
      const { spawn } = await import('node:child_process');
      // Filter secrets per allowlist
      let stepEnv = allSecretEnv;
      if (allowMap.size) {
        const allowed = allowMap.get(step.name);
        if (allowed) {
          stepEnv = {} as Record<string,string>;
          for (const k of Object.keys(allSecretEnv)) if (allowed.has(k)) stepEnv[k] = allSecretEnv[k];
        } else {
          stepEnv = {} as Record<string,string>; // no secrets allowed for this step
        }
      }
      const output: string = await new Promise((resolve) => {
        const child = spawn(step.command, { cwd: workspace, shell: true, env: { ...process.env, ...stepEnv } });
        const timeout = setTimeout(() => {
          try { child.kill(); } catch {}
        }, step.timeout_ms || defaultTimeout);
        let buf = '';
        let canceled = false;
        child.stdout?.on('data', d => { buf += d.toString(); });
        child.stderr?.on('data', d => { buf += d.toString(); });
        const finish = (code: number | null) => {
          clearTimeout(timeout);
          if (buf.length > 50000) buf = buf.slice(0, 50000) + '\n...[truncated]';
          if (maskRegexes.length) {
            for (const re of maskRegexes) buf = buf.replace(re, '***');
          }
          step.exit_code = canceled ? -1 : (typeof code === 'number' ? code : -1);
          resolve(buf);
        };
        child.on('close', (code) => finish(code));
        child.on('error', () => { step.exit_code = -1; resolve('execution error'); });
        // Poll for cancellation
        const interval = setInterval(() => {
          if ((run.status as any) === 'canceled') {
            try { canceled = true; child.kill(); } catch {}
            clearInterval(interval);
            runState.status = 'canceled';
          }
        }, 100);
      });
  step.output = output;
  if ((run.status as any) === 'canceled' || runState.status === 'canceled') {
        runState.status = 'canceled';
        step.status = 'canceled';
        step.finished_at = nowIso();
        updatePipelineRun(run);
        break;
      }
      if (step.exit_code && step.exit_code !== 0) {
        step.status = 'failed';
        step.finished_at = nowIso();
  runState.status = 'failed'; run.status = runState.status as PipelineRun['status']; updatePipelineRun(run); break;
      } else {
        step.status = 'success'; step.finished_at = nowIso(); updatePipelineRun(run);
      }
    } catch (e) {
  step.status = 'failed'; step.output = String(e); step.exit_code = -1; step.finished_at = nowIso(); runState.status = 'failed'; run.status = runState.status as PipelineRun['status']; updatePipelineRun(run); break;
    }
  }
  if (runState.status === 'running') { runState.status = 'success'; run.status = runState.status as PipelineRun['status']; }
  run.finished_at = nowIso(); updatePipelineRun(run);
}

// Cancel a queued or running pipeline run
export function cancelPipelineRun(runId: number) {
  const db = load();
  const run = db.pipeline_runs.find(r => r.id === runId);
  if (!run) return false;
  if (run.status === 'queued' || run.status === 'running') {
    run.status = 'canceled';
    run.finished_at = nowIso();
    updatePipelineRun(run);
    return true;
  }
  return false;
}

export function triggerPipelinesForEvent(repo_id: number, event: string, workspace: string, commit?: string | null) {
  const db = load();
  let pipes = db.pipelines.filter(p => p.repo_id === repo_id && p.triggers.includes(event.toLowerCase()));
  // Auto default pipeline generation: if no pipelines at all for repo, create a simple default
  if (db.pipelines.filter(p=>p.repo_id===repo_id).length === 0) {
    try {
      const defaultPipe = createPipeline(repo_id, 'default', ['push','pull_request','pull_request.merged'], { steps: [ { name: 'echo', run: 'echo "StackJet default pipeline"' } ] });
      pipes = [defaultPipe];
    } catch {}
  }
  for (const p of pipes) {
    try {
      const steps = Array.isArray(p.config?.steps) ? p.config.steps.map((s: any, i: number) => ({ name: s.name || `step-${i+1}`, command: s.run || s.command || '' })).filter((s:any)=>s.command) : [];
      const run = createPipelineRun(p.id, repo_id, event, steps, commit);
      // fire async
      setTimeout(()=>{ executePipelineRun(run.id, workspace); }, 10);
    } catch {}
  }
}

// Repo secrets CRUD (simple hash storage; plaintext not retrievable)
export function listRepoSecrets(repo_id: number) {
  return load().repo_secrets.filter(s => s.repo_id === repo_id).map(s => ({ id: s.id, key: s.key, created_at: s.created_at }));
}
export function createRepoSecret(repo_id: number, key: string, value: string) {
  const db = load();
  key = key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (!key) throw new Error('invalid_key');
  if (db.repo_secrets.some(s => s.repo_id === repo_id && s.key === key)) throw new Error('secret_exists');
  const id = nextId('repo_secrets');
  const value_hash = sha256Hex(value);
  // Encrypt secret at rest if server key present; fallback to base64 for legacy behavior
  let value_enc: string;
  const keyMat = process.env.STACKJET_SERVER_KEY;
  if (keyMat) {
    try {
      // Derive 32-byte key via SHA-256 of provided key material
      const { createHash, randomBytes, createCipheriv } = require('node:crypto');
      const keyBuf: Buffer = createHash('sha256').update(keyMat).digest();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', keyBuf, iv);
      const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      // Store as base64: v1:iv:cipher:tag
      value_enc = 'enc:v1:' + [iv, enc, tag].map(b=>b.toString('base64')).join(':');
    } catch {
      value_enc = Buffer.from(value, 'utf8').toString('base64');
    }
  } else {
    value_enc = Buffer.from(value, 'utf8').toString('base64');
  }
  db.repo_secrets.push({ id, repo_id, key, value_hash, value_enc, created_at: nowIso(), rotated_at: null });
  persist();
  return { id, key };
}
export function rotateRepoSecret(repo_id: number, key: string, newValue: string) {
  const db = load();
  key = key.trim().toUpperCase();
  const s = db.repo_secrets.find(x => x.repo_id === repo_id && x.key === key);
  if (!s) throw new Error('secret_not_found');
  s.value_hash = sha256Hex(newValue);
  const keyMat = process.env.STACKJET_SERVER_KEY;
  if (keyMat) {
    try {
      const { createHash, randomBytes, createCipheriv } = require('node:crypto');
      const keyBuf: Buffer = createHash('sha256').update(keyMat).digest();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', keyBuf, iv);
      const enc = Buffer.concat([cipher.update(newValue, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      s.value_enc = 'enc:v1:' + [iv, enc, tag].map((b:Buffer)=>b.toString('base64')).join(':');
    } catch { s.value_enc = Buffer.from(newValue, 'utf8').toString('base64'); }
  } else {
    s.value_enc = Buffer.from(newValue, 'utf8').toString('base64');
  }
  s.rotated_at = nowIso();
  persist();
  return { key: s.key, rotated_at: s.rotated_at };
}
export function deleteRepoSecret(repo_id: number, id: number) {
  const db = load();
  const i = db.repo_secrets.findIndex(s => s.repo_id === repo_id && s.id === id);
  if (i >= 0) { db.repo_secrets.splice(i, 1); persist(); }
}
export function getSecretEnv(repo_id: number): Record<string,string> {
  const env: Record<string,string> = {};
  for (const s of load().repo_secrets.filter(x=>x.repo_id===repo_id)) {
    if (s.value_enc) {
      // Decrypt if encrypted, else treat as legacy base64
      if (s.value_enc.startsWith('enc:v1:')) {
        const keyMat = process.env.STACKJET_SERVER_KEY || '';
        const parts = s.value_enc.split(':');
        if (keyMat && parts.length === 5) {
          try {
            const { createHash, createDecipheriv } = require('node:crypto');
            const keyBuf: Buffer = createHash('sha256').update(keyMat).digest();
            const iv = Buffer.from(parts[2], 'base64');
            const data = Buffer.from(parts[3], 'base64');
            const tag = Buffer.from(parts[4], 'base64');
            const decipher = createDecipheriv('aes-256-gcm', keyBuf, iv);
            decipher.setAuthTag(tag);
            const dec = Buffer.concat([decipher.update(data), decipher.final()]);
            env[s.key] = dec.toString('utf8');
            continue;
          } catch {
            env[s.key] = '';
            continue;
          }
        } else {
          env[s.key] = '';
          continue;
        }
      }
      try { env[s.key] = Buffer.from(s.value_enc, 'base64').toString('utf8'); } catch { env[s.key] = ''; }
    } else {
      env[s.key] = ''; // legacy secret without stored value
    }
  }
  return env;
}

// Permission checks
export function getUserRepoRole(user_id: number, repo: Repo): 'owner' | 'admin' | 'write' | 'read' | 'none' {
  if (repo.owner_type === 'user' && repo.owner_id === user_id) return 'owner';
  if (repo.owner_type === 'org') {
    const m = load().memberships.find(m => m.org_id === repo.owner_id && m.user_id === user_id);
    if (m && (m.role === 'owner' || m.role === 'admin')) return 'admin';
    if (m) return 'read';
  }
  const collab = load().repo_collaborators.find(c => c.repo_id === repo.id && c.user_id === user_id);
  return collab?.role ?? 'none';
}

export function canReadRepo(user_id: number | null, repo: Repo): boolean {
  if (repo.visibility === 'public') return true;
  if (!user_id) return false;
  const role = getUserRepoRole(user_id, repo);
  return role !== 'none';
}

export function canWriteRepo(user_id: number | null, repo: Repo): boolean {
  if (!user_id) return false;
  const role = getUserRepoRole(user_id, repo);
  return role === 'owner' || role === 'admin' || role === 'write';
}

export function canPushToBranch(user_id: number | null, repo: Repo, branch: string): boolean {
  if (!canWriteRepo(user_id, repo)) return false;
  // evaluate branch rules; default allowed for write/admin/owner
  const rules = listBranchRules(repo.id);
  if (rules.length === 0) return true;
  const role = user_id ? getUserRepoRole(user_id, repo) : 'none';
  // find the most specific matching rule: choose the first match in insertion order
  for (const r of rules) {
    if (branchMatches(r.pattern, branch)) {
      if (role === 'owner') return true; // owner always allowed
      return r.allowed_roles.includes(role as any);
    }
  }
  return true; // if no rule matched, allow
}

// 2FA (TOTP)
export function setTotpPending(user_id: number, secret: string, minutesValid = 10) {
  const db = load();
  // replace existing if present
  db.totp_pending = db.totp_pending.filter(p => p.user_id !== user_id);
  db.totp_pending.push({ user_id, secret, created_at: nowIso(), expires_at: new Date(Date.now() + minutesValid * 60_000).toISOString() });
  persist();
}
export function getTotpPending(user_id: number) {
  const p = load().totp_pending.find(p => p.user_id === user_id && p.expires_at > nowIso());
  return p || null;
}
export function clearTotpPending(user_id: number) {
  const db = load();
  const before = db.totp_pending.length;
  db.totp_pending = db.totp_pending.filter(p => p.user_id !== user_id);
  if (db.totp_pending.length !== before) persist();
}
export function enableTotp(user_id: number, secret: string, recovery_codes: string[]) {
  const db = load();
  const u = getUserById(user_id);
  if (!u) throw new Error('user_not_found');
  u.totp_secret = secret;
  u.updated_at = nowIso();
  // replace recovery codes
  db.totp_recovery = db.totp_recovery.filter(r => r.user_id !== user_id);
  for (const code of recovery_codes) db.totp_recovery.push({ user_id, code_hash: sha256Hex(code) });
  persist();
}
export function disableTotp(user_id: number) {
  const db = load();
  const u = getUserById(user_id);
  if (!u) return;
  u.totp_secret = null;
  u.updated_at = nowIso();
  db.totp_recovery = db.totp_recovery.filter(r => r.user_id !== user_id);
  db.totp_pending = db.totp_pending.filter(p => p.user_id !== user_id);
  persist();
}
export function hasTotp(user_id: number) {
  const u = getUserById(user_id);
  return !!(u && u.totp_secret);
}
export function verifyAndConsumeRecoveryCode(user_id: number, code: string) {
  const db = load();
  const h = sha256Hex(code);
  const rec = db.totp_recovery.find(r => r.user_id === user_id && r.code_hash === h && !r.used_at);
  if (!rec) return false;
  rec.used_at = nowIso();
  persist();
  return true;
}
export function replaceRecoveryCodes(user_id: number, codes: string[]) {
  const db = load();
  db.totp_recovery = db.totp_recovery.filter(r => r.user_id !== user_id);
  for (const c of codes) db.totp_recovery.push({ user_id, code_hash: sha256Hex(c) });
  persist();
}
