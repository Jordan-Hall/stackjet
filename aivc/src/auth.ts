import { promises as fsp } from "node:fs";
import { join } from "node:path";
import type { RepoPaths } from "./types";
import { ensureDir, writeFileAtomic } from "./util";

export interface Origin {
  id: string;
  url: string;
  name?: string;
}

export interface Credential {
  originId: string;
  user?: string;
  token: string; // plaintext token; consider integrating system keychain in future
}

export interface Config {
  activeOriginId?: string;
}

async function readJson<T>(p: string, fallback: T): Promise<T> {
  try { return JSON.parse(await fsp.readFile(p, "utf8")) as T; } catch { return fallback; }
}

export async function readOrigins(paths: RepoPaths): Promise<Origin[]> {
  const p = join(paths.meta, "origins.json");
  return readJson<Origin[]>(p, []);
}

export async function writeOrigins(paths: RepoPaths, list: Origin[]): Promise<void> {
  await ensureDir(paths.meta);
  await writeFileAtomic(join(paths.meta, "origins.json"), JSON.stringify(list, null, 2));
}

export async function readCredentials(paths: RepoPaths): Promise<Credential[]> {
  const p = join(paths.meta, "credentials.json");
  return readJson<Credential[]>(p, []);
}

export async function writeCredentials(paths: RepoPaths, list: Credential[]): Promise<void> {
  await ensureDir(paths.meta);
  await writeFileAtomic(join(paths.meta, "credentials.json"), JSON.stringify(list, null, 2));
}

export async function readConfig(paths: RepoPaths): Promise<Config> {
  const p = join(paths.meta, "config.json");
  return readJson<Config>(p, {});
}

export async function writeConfig(paths: RepoPaths, cfg: Config): Promise<void> {
  await ensureDir(paths.meta);
  await writeFileAtomic(join(paths.meta, "config.json"), JSON.stringify(cfg, null, 2));
}

export async function setActiveOrigin(paths: RepoPaths, id: string): Promise<Config> {
  const cfg = await readConfig(paths);
  cfg.activeOriginId = id;
  await writeConfig(paths, cfg);
  return cfg;
}

export async function getActiveOrigin(paths: RepoPaths): Promise<Origin | undefined> {
  const cfg = await readConfig(paths);
  if (!cfg.activeOriginId) return undefined;
  const origins = await readOrigins(paths);
  return origins.find(o => o.id === cfg.activeOriginId);
}
