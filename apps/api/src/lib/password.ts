import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * Passwords of the team (staff). They are never stored: only a slow, salted hash is.
 * scrypt is made to be slow and to need memory, so guessing many passwords on a stolen copy is very expensive.
 * Format: scrypt$N$r$p$salt$hash (so the cost can be raised later and old hashes still work).
 */
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_BYTES = 64;
const SALT_BYTES = 16;
const MAX_MEM = 128 * N * R * 2; // a little more than scrypt needs (about 32 MB)

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  const options: ScryptOptions = { N: n, r, p, maxmem: Math.max(MAX_MEM, 128 * n * r * 2) };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, KEY_BYTES, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

/** true only when the password matches. A malformed stored value is simply "no". */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [n, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![n, r, p].every((v) => Number.isInteger(v) && v > 0) || n > 2 ** 20 || r > 32 || p > 4) return false;
  const salt = Buffer.from(parts[4]!, 'base64url');
  const expected = Buffer.from(parts[5]!, 'base64url');
  if (salt.length < 8 || expected.length !== KEY_BYTES) return false;
  const actual = await derive(password, salt, n, r, p);
  return timingSafeEqual(actual, expected);
}

/** A hash nobody can match. Used so "no such user" takes as long as "wrong password" (no way to learn which names exist). */
let decoy: Promise<string> | null = null;
export const decoyHash = (): Promise<string> => (decoy ??= hashPassword(randomBytes(24).toString('base64url')));

/** A staff password must be long: a phrase is better than a short mix of signs. */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return 'The password must have at least 12 characters';
  if (password.length > 200) return 'The password is too long';
  if (new Set(password).size < 6) return 'The password is too simple';
  return null;
}
