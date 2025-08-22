import { afterAll } from 'bun:test';
import { rmSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temps: string[] = [];

// Optional one-time purge of stray test directories left in repository root from older runs.
// Enable by setting STACKJET_TEST_PURGE_ROOT=1 (or any truthy value) when invoking tests.
try {
  if (process.env.STACKJET_TEST_PURGE_ROOT) {
    const prefixes = [
      'stackjet-test-','stackjet-ih-','stackjet-merge-clean-','stackjet-diff-branches-',
      'stackjet-pipeline-create-','stackjet-pipeline-detect-','stackjet-hub-data-'
    ];
    const root = process.cwd();
    let purged = 0;
    for (const name of readdirSync(root)) {
      if (!prefixes.some(p => name.startsWith(p))) continue;
      try {
        const full = require('node:path').join(root, name);
        if (statSync(full).isDirectory()) { rmSync(full, { recursive: true, force: true }); purged++; }
      } catch {}
    }
    if (process.env.STACKJET_TEST_DEBUG_CLEANUP) {
      // eslint-disable-next-line no-console
      console.error(`[temp-cleanup] purged ${purged} stray root test dir(s)`);
    }
  }
} catch {}

// Register an externally-created temp directory for cleanup
export function registerTemp(dir: string) { temps.push(dir); return dir; }

// Create + register a temp directory with a prefix. If prefix doesn't end with '-', append one.
export function createTempDir(prefix = 'stackjet-test-') {
  if (!prefix.endsWith('-')) prefix += '-';
  // Use OS tmpdir to avoid cluttering project root.
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

afterAll(() => {
  let removed = 0;
  for (const d of temps) {
    try { rmSync(d, { recursive: true, force: true }); removed++; } catch {}
  }
  // Light, optional visibility in verbose runs; suppressed by default test reporters.
  if (process.env.STACKJET_TEST_DEBUG_CLEANUP) {
    // eslint-disable-next-line no-console
    console.error(`[temp-cleanup] removed ${removed} temp dir(s)`);
  }
});
