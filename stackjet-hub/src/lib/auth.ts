import { cookies } from 'next/headers';
import { load, nowIso, verifyPassword, hashPassword, insertUser, insertSession, deleteSession, getUserForSession, findUserByEmailOrUsername, insertPat, hasTotp, verifyAndConsumeRecoveryCode } from './store';
import { randomBytes, createHmac } from 'node:crypto';

const SESSION_COOKIE = 'sj_session';
const SESSION_TTL_DAYS = 30;

export function setSessionCookie(id: string) {
  const c = cookies();
  const maxAge = SESSION_TTL_DAYS * 24 * 60 * 60;
  c.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: false,
    maxAge,
  });
}

export function clearSessionCookie() {
  cookies().set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
}

export function readSessionId(): string | null {
  return cookies().get(SESSION_COOKIE)?.value ?? null;
}

export function createSession(userId: number) {
  return insertSession(userId);
}

export function destroySession(id: string) {
  deleteSession(id);
}

export function currentUser() {
  const sid = readSessionId();
  if (!sid) return null;
  return getUserForSession(sid);
}

export function registerUser(email: string, username: string, name: string | null, password: string) {
  const pw = hashPassword(password);
  return insertUser(email, username, name, pw);
}

export function loginUser(identifier: string, password: string) {
  const user = findUserByEmailOrUsername(identifier);
  if (!user) return null;
  if (!verifyPassword(password, user.password_hash)) return null;
  return user;
}

export function createPat(userId: number, name: string, scopes: string, daysValid = 365) {
  return insertPat(userId, name, scopes, daysValid);
}

export function verifyPat(pat: string) {
  if (!pat) return null;
  const { findPat } = require('./store') as typeof import('./store');
  return findPat(pat);
}

// TOTP helpers
function base32Encode(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0, output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}
function base32Decode(str: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const map: Record<string, number> = {};
  for (let i = 0; i < alphabet.length; i++) map[alphabet[i]] = i;
  let bits = 0, value = 0;
  const out: number[] = [];
  str = str.replace(/=+$/,'').toUpperCase();
  for (const ch of str) {
    const v = map[ch];
    if (v === undefined) continue;
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
export function generateTotpSecret(bytes = 20): string {
  const rb = randomBytes(bytes);
  return base32Encode(new Uint8Array(rb.buffer, rb.byteOffset, rb.byteLength));
}
export function totpCode(secret: string, timeStep = 30, digits = 6, t?: number) {
  const counter = Math.floor(((t ?? Date.now()) / 1000) / timeStep);
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(BigInt(counter));
  const keyBytes = base32Decode(secret);
  const msg = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const h = createHmac('sha1', keyBytes as any).update(msg as any).digest();
  const offset = h[h.length - 1] & 0x0f;
  const code = ((h.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).toString().padStart(digits, '0');
  return code;
}
export function verifyTotp(secret: string, code: string, window = 1) {
  const now = Date.now();
  for (let w = -window; w <= window; w++) {
    const c = totpCode(secret, 30, 6, now + w * 30_000);
    if (c === code) return true;
  }
  return false;
}
export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) codes.push(randomBytes(5).toString('hex'));
  return codes;
}
