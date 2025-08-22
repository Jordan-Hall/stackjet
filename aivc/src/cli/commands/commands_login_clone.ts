import { repoPaths } from '../../store';
import { initRepo } from '../../repo';
import { getProc } from '../cli_util';
import type { CLIContext } from '../cli_util';

export async function handleLoginClone(ctx: CLIContext): Promise<boolean> {
  if (ctx.cmd === 'login') {
    let url = ctx.getFlag('url') ?? (getProc().env?.STACKJET_DEFAULT_URL || 'http://localhost:3000');
    let token = ctx.getFlag('token');
    let user = ctx.getFlag('user');
    const originId = ctx.getFlag('id') ?? 'stackjet';
    if (!url) { console.error('--url required'); ctx.setExit(2); return true; }
    const root = ctx.getCwd();
    const paths = repoPaths(root);
    try { await initRepo(root); } catch {}
    async function prompt(question: string): Promise<string> {
      const proc: any = getProc();
      if (!proc.stdin || !proc.stdout || !proc.stdin.isTTY) return '';
      const rl = (await import('node:readline')).createInterface({ input: proc.stdin, output: proc.stdout });
      return await new Promise(res => { rl.question(question, (ans: string) => { rl.close(); res(ans.trim()); }); });
    }
    const { readOrigins, writeOrigins, setActiveOrigin, readCredentials, writeCredentials } = await import('../../auth');
    const origins = await readOrigins(paths);
    if (!origins.some(o=>o.id===originId)) { origins.push({ id: originId, url }); await writeOrigins(paths, origins); }
    await setActiveOrigin(paths, originId);
    const creds = await readCredentials(paths);
    const idx = creds.findIndex(c=>c.originId===originId);
    if (!token) token = await prompt('Enter Personal Access Token: ');
    if (!token) { console.error('token required'); ctx.setExit(2); return true; }
    const entry: any = { originId, token }; if (user) entry.user = user;
    if (idx>=0) creds[idx]=entry; else creds.push(entry); await writeCredentials(paths, creds);
    try {
      const r = await fetch(url.replace(/\/$/, '') + '/api/auth/me');
      if (r.ok) { const j: any = await r.json(); if (!user && j?.user?.username) { user = j.user.username; const c2 = await readCredentials(paths); const i2 = c2.findIndex(c=>c.originId===originId); if (i2>=0) { (c2[i2] as any).user = user; await writeCredentials(paths, c2); } } }
    } catch {}
    ctx.print({ ok: true, origin: originId, user: user || null });
    return true;
  }
  if (ctx.cmd === 'clone') {
    const repoUrl = ctx.argv[3]; if (!repoUrl) return true;
    const token = ctx.getFlag('token'); const user = ctx.getFlag('user');
    let originUrl = repoUrl; let m = repoUrl.match(/^(https?:\/\/[^/]+)\/(.+?)\/(.+?)\/?$/); let owner=''; let name='';
    if (m) { originUrl = m[1]; owner = m[2]; name = m[3].replace(/\/$/,''); }
    const cwd = ctx.getCwd(); const targetDir = name ? name : 'repo';
    const fs = await import('node:fs/promises'); try { await fs.mkdir(targetDir); } catch {}
    const path = await import('node:path'); const repoRoot = path.resolve(cwd, targetDir);
    await initRepo(repoRoot); const paths = repoPaths(repoRoot);
    const { readOrigins, writeOrigins, setActiveOrigin, readCredentials, writeCredentials } = await import('../../auth');
    const origins = await readOrigins(paths); const originId='stackjet'; if (!origins.some(o=>o.id===originId)) { origins.push({ id: originId, url: originUrl }); await writeOrigins(paths, origins); }
    await setActiveOrigin(paths, originId);
    if (token) { const creds = await readCredentials(paths); const idx = creds.findIndex(c=>c.originId===originId); const entry:any={ originId, token }; if (user) entry.user=user; if (idx>=0) creds[idx]=entry; else creds.push(entry); await writeCredentials(paths, creds); }
    const { pullFromActive } = await import('../../repo'); let pulled=false; try { const r=await pullFromActive(paths); pulled=!!r?.ok; } catch {}
    // Public clone path: for file:// remotes we allow pulling without credentials by performing a direct object copy fallback
    if (!pulled && !token) {
      try {
        // Attempt lightweight public copy if remote is file:// and no creds
        if (repoUrl.startsWith('file://')) {
          let remotePath = repoUrl.replace(/^file:\/\//,'');
          // Normalize /C:/ style Windows paths
          if (/^\/[A-Za-z]:\//.test(remotePath)) remotePath = remotePath.slice(1);
          const { repoPaths } = await import('../../store');
          const remotePaths = repoPaths(remotePath);
          const fs = await import('node:fs/promises');
          let copied = 0;
          try {
            const dirs = await fs.readdir(remotePaths.objects, { withFileTypes: true });
            for (const d of dirs) {
              if (!d.isDirectory()) continue;
              const sub = (await fs.readdir(remotePaths.objects + '/' + d.name)).filter(f=>f.endsWith('.json'));
              for (const f of sub) {
                try {
                  const raw = await fs.readFile(remotePaths.objects + '/' + d.name + '/' + f, 'utf8');
                  const id = f.replace(/\.json$/,'');
                  const { writeObjectRaw } = await import('../../store');
                  await writeObjectRaw(paths, id as any, raw);
                  copied++;
                } catch {}
              }
            }
          } catch {}
          if (copied>0) {
            // attempt to pull refs now via another pull (will succeed due to objects existing but creds still absent -> patch refs manually)
            const { readRefs, writeRefs } = await import('../../store');
            const remoteRefsPath = remotePaths.meta + '/refs.json';
            try { const raw = await fs.readFile(remoteRefsPath,'utf8'); const remoteRefs = JSON.parse(raw); const refs = await readRefs(paths); if (!refs.headCommit) { refs.headCommit = remoteRefs.headCommit || remoteRefs.master || remoteRefs.main; await writeRefs(paths, refs); } } catch {}
            pulled = true;
          }
        }
      } catch {}
    }
    if (!pulled && !token) { const proc:any=getProc(); if (proc.stdin?.isTTY) { const rl=(await import('node:readline')).createInterface({ input: proc.stdin, output: proc.stdout }); const ask=(q:string)=>new Promise<string>(res=>rl.question(q,a=>res(a.trim()))); const newToken=await ask('Enter Personal Access Token (leave blank for public): '); let newUser=user; if (!newUser) newUser=await ask('Enter username (optional): '); rl.close(); if (newToken) { const creds=await readCredentials(paths); const idx=creds.findIndex(c=>c.originId===originId); const entry:any={ originId, token:newToken }; if (newUser) entry.user=newUser; if (idx>=0) creds[idx]=entry; else creds.push(entry); await writeCredentials(paths, creds); try { await pullFromActive(paths); } catch {} } } }
    ctx.print({ ok: true, path: repoRoot, owner, name });
    return true;
  }
  return false;
}
