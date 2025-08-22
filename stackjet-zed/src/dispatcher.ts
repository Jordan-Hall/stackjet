#!/usr/bin/env node
/**
 * StackJet Zed Dispatcher (prototype)
 * Provides a CLI surface Zed can call until native APIs are available.
 * Commands:
 *   status
 *   commit --message <msg>
 *   diff --a <tree> --b <tree> --path <file> [--context N]
 *   diff-rich (alias of diff)
 *   set-context <N>
 *   get-context
 *   ai-review
 *   push
 *   pull
 */
import { stackjetCommit, stackjetDiffSingleFile as diffSingleFile, stackjetAIReview, stackjetPush, stackjetPull, stackjetSnapshot } from './main.js';
import { readFile as rf } from 'node:fs/promises';
import { existsSync as exists } from 'node:fs';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';

const PREF_PATH = '.stackjet/zed_prefs.json';

interface Prefs { diffContext?: number }
async function readPrefs(): Promise<Prefs> {
  try { const raw = await readFile(PREF_PATH,'utf8'); return JSON.parse(raw); } catch { return {}; }
}
async function writePrefs(p: Prefs) {
  if (!existsSync('.stackjet')) mkdirSync('.stackjet');
  await writeFile(PREF_PATH, JSON.stringify(p, null, 2));
}

// Expose helpers when imported (optional future consumption)
export async function getContextPreference(): Promise<number> {
  const p = await readPrefs();
  return p.diffContext ?? 3;
}
export async function setContextPreference(n: number) {
  const p = await readPrefs(); p.diffContext = n; await writePrefs(p); return p.diffContext; }

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  try {
    switch (cmd) {
      case 'status': {
        // Lightweight status: expose baseTree and currentTree plus changed flag for given file paths (future expansion)
        const cwd = process.cwd();
        let currentTree: string | null = null;
        try { currentTree = await stackjetSnapshot(); } catch {}
        let baseTree: string | null = null;
        try {
          const refsPath = join(cwd,'.stackjet','meta','refs.json');
          if (exists(refsPath)) {
            const refs = JSON.parse(await rf(refsPath,'utf8'));
            if (refs.headCommit) {
              const commitId = refs.headCommit;
              const commitFile = join(cwd,'.stackjet','objects',commitId.slice(0,6), commitId + '.json');
              try { const commitRaw = JSON.parse(await rf(commitFile,'utf8')); baseTree = commitRaw.payload?.tree || null; } catch {}
            } else if (refs.head) baseTree = refs.head;
          }
        } catch {}
        console.log(JSON.stringify({ ok: true, baseTree, currentTree }));
        break;
      }
      case 'commit': {
        const mi = argv.indexOf('--message');
        if (mi === -1 || !argv[mi+1]) throw new Error('missing --message');
        const c = await stackjetCommit(argv[mi+1]);
        console.log(JSON.stringify(c, null, 2));
        break;
      }
  case 'diff':
      case 'diff-rich': {
        const aI = argv.indexOf('--a');
        const bI = argv.indexOf('--b');
        const pI = argv.indexOf('--path');
        const cI = argv.indexOf('--context');
        let pathArg = pI !== -1 ? argv[pI+1] : undefined;
        if (!pathArg) throw new Error('usage: diff [--a <tree>] [--b <tree>] --path <file> [--context N]');
        let aTree = aI !== -1 ? argv[aI+1] : undefined;
        let bTree = bI !== -1 ? argv[bI+1] : undefined;
        // Auto resolve missing tree ids by reading refs + snapshot directly
        if (!aTree || !bTree) {
          const cwd = process.cwd();
            let currentFromSnap: string | null = null;
            try { currentFromSnap = await stackjetSnapshot(); } catch {}
            let baseFromRefs: string | null = null;
            try {
              const refsPath = join(cwd,'.stackjet','meta','refs.json');
              if (exists(refsPath)) {
                const refs = JSON.parse(await rf(refsPath,'utf8'));
                if (refs.headCommit) {
                  const commitId = refs.headCommit;
                  const commitFile = join(cwd,'.stackjet','objects',commitId.slice(0,6), commitId + '.json');
                  try { const commitRaw = JSON.parse(await rf(commitFile,'utf8')); baseFromRefs = commitRaw.payload?.tree || null; } catch {}
                } else if (refs.head) {
                  baseFromRefs = refs.head;
                }
              }
            } catch {}
            if (!aTree) aTree = baseFromRefs;
            if (!bTree) bTree = currentFromSnap;
            if (!aTree || !bTree) throw new Error('Cannot auto-resolve trees; specify --a and --b explicitly.');
        }
        let context: number | undefined;
        if (cI !== -1 && argv[cI+1]) context = Number(argv[cI+1]);
        if (context === undefined || Number.isNaN(context)) {
          const prefs = await readPrefs();
          context = prefs.diffContext ?? 3;
        }
        const diff = await diffSingleFile({ a: aTree!, b: bTree!, path: pathArg, context });
        console.log(JSON.stringify(diff, null, 2));
        break;
      }
      case 'set-context': {
        const val = Number(argv[1]);
        if (!Number.isFinite(val) || val < 0) throw new Error('provide non-negative number');
        const prefs = await readPrefs(); prefs.diffContext = val; await writePrefs(prefs);
        console.log(JSON.stringify({ ok: true, diffContext: val }));
        break; }
      case 'get-context': {
        const prefs = await readPrefs(); console.log(JSON.stringify({ diffContext: prefs.diffContext ?? 3 })); break;
      }
      case 'ai-review': {
        const { stackjetAIReview } = await import('./main.js');
        const r = await stackjetAIReview();
        console.log(r);
        break;
      }
      case 'push': {
        const { stackjetPush } = await import('./main.js');
        const r = await stackjetPush();
        console.log(JSON.stringify(r, null, 2));
        break;
      }
      case 'pull': {
        const { stackjetPull } = await import('./main.js');
        const r = await stackjetPull();
        console.log(JSON.stringify(r, null, 2));
        break;
      }
      default:
        console.error('Unknown command');
        process.exitCode = 2;
    }
  } catch (e:any) {
    console.error('Error:', e.message || e);
    process.exitCode = 1;
  }
}

main();
