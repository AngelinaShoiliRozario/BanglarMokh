import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const hmacHex = (key: Buffer | Uint8Array, data: string): string => createHmac('sha256', key).update(data).digest('hex');
export const sha256Hex = (data: string): string => createHash('sha256').update(data).digest('hex');
export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export const randomHex = (bytes = 16): string => randomBytes(bytes).toString('hex');

/** 6 digits from a cryptographically secure generator (never Math.random). */
export const randomOtp = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Compare two hex strings without leaking where they differ. */
export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}
