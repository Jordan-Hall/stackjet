import { promises as fsp } from 'node:fs';
import { join, extname } from 'node:path';
import type { RepoPaths } from './types';

export type HookEvent = 'pre-snapshot' | 'post-snapshot' | 'pre-push' | 'post-push' | 'pre-pull' | 'post-pull';

async function runHookFile(file: string): Promise<void> {
  const ext = extname(file);
  try {
    if (ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '.ts') {
      // dynamic import (Bun/Node will execute)
      await import(file + '?cacheBust=' + Date.now());
    } else if (ext === '.sh') {
      const { execFile } = await import('node:child_process');
      await new Promise<void>((resolve) => {
        execFile(process.env.SHELL || 'bash', [file], (err) => { resolve(); });
      });
    }
  } catch {
    // Ignore individual hook failures for now
  }
}

export async function runHooks(paths: RepoPaths, event: HookEvent): Promise<void> {
  const dir = join(paths.root, '.stackjet', 'hooks');
  let files: string[] = [];
  try { files = await fsp.readdir(dir); } catch { return; }
  const matches = files.filter(f => f.startsWith(event + '.'));
  for (const f of matches) {
    await runHookFile(join(dir, f));
  }
}
