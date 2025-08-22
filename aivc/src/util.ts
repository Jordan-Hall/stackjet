import { createHash, randomUUID } from "node:crypto";
import { promises as fsp } from "node:fs";
import { dirname } from "node:path";

export function sha256Hex(input: string | Uint8Array): string {
  const h = createHash("sha256");
  h.update(typeof input === "string" ? Buffer.from(input) : input);
  return h.digest("hex");
}

export function newId(): `oj_${string}` {
  const id = sha256Hex(randomUUID());
  return `oj_${id}` as const;
}

export async function ensureDir(path: string): Promise<void> {
  await fsp.mkdir(path, { recursive: true });
}

export async function writeFileAtomic(path: string, data: string | Uint8Array): Promise<void> {
  const tmp = path + ".tmp-" + Math.random().toString(36).slice(2);
  await ensureDir(dirname(path));
  await fsp.writeFile(tmp, data);
  await fsp.rename(tmp, path);
}

export function isTextBuffer(buf: Buffer): boolean {
  // Simple heuristic: reject NUL bytes
  const s = buf.toString("latin1");
  return !/\x00/.test(s);
}
