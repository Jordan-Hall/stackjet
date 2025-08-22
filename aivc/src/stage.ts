import { promises as fsp } from 'node:fs';
import { join, dirname } from 'node:path';
import { ensureDir, writeFileAtomic } from './util';

interface StageData { paths: string[] }

function stageFile(root: string) { return join(root, '.stackjet', 'stage.json'); }

export async function readStage(root: string): Promise<StageData> {
  try { const raw = await fsp.readFile(stageFile(root), 'utf8'); const json = JSON.parse(raw); if (Array.isArray(json.paths)) return { paths: json.paths as string[] }; } catch {}
  return { paths: [] };
}

export async function writeStage(root: string, data: StageData): Promise<void> {
  const p = stageFile(root); await ensureDir(dirname(p)); await writeFileAtomic(p, JSON.stringify({ paths: Array.from(new Set(data.paths)).sort() }, null, 2));
}

export async function addToStage(root: string, paths: string[]): Promise<StageData> {
  const cur = await readStage(root); const set = new Set(cur.paths); for (const p of paths) if (p) set.add(p.replace(/^[./]+/, ''));
  const next = { paths: Array.from(set).sort() }; await writeStage(root, next); return next;
}

export async function removeFromStage(root: string, paths: string[]): Promise<StageData> {
  const cur = await readStage(root); const remove = new Set(paths.map(p=>p.replace(/^[./]+/, ''))); const next = { paths: cur.paths.filter(p=>!remove.has(p)) }; await writeStage(root, next); return next;
}

export async function clearStage(root: string): Promise<void> { await writeStage(root, { paths: [] }); }
