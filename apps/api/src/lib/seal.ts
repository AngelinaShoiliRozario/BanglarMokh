import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * Small tools to lock data with AES-256-GCM (it hides the data AND notices if someone changed it).
 * Used by the private file store, by the staff authenticator secret and by a few small secrets kept in the database.
 */

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** One key for each purpose, all made from the one master key. A leak of one purpose cannot be reused for another. */
export function deriveKey(master: Buffer, purpose: string): Buffer {
  return Buffer.from(hkdfSync('sha256', master, 'banglarmokh/private/v1', purpose, 32));
}

/**
 * Lock bytes. `aad` ties the result to ONE thing (a file id, a staff id), so a locked value copied to another row cannot be opened there.
 * Result: iv | ciphertext | tag.
 */
export function sealBytes(key: Buffer, plain: Buffer, aad: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]);
}

/** Open bytes made by sealBytes(). Throws when the key, the `aad` or even one byte is wrong. */
export function openBytes(key: Buffer, sealed: Buffer, aad: string): Buffer {
  if (sealed.length < IV_BYTES + TAG_BYTES) throw new Error('Locked data is too short');
  const iv = sealed.subarray(0, IV_BYTES);
  const tag = sealed.subarray(sealed.length - TAG_BYTES);
  const ct = sealed.subarray(IV_BYTES, sealed.length - TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

export const sealText = (key: Buffer, plain: string, aad: string): string => sealBytes(key, Buffer.from(plain, 'utf8'), aad).toString('base64url');
export const openText = (key: Buffer, sealed: string, aad: string): string => openBytes(key, Buffer.from(sealed, 'base64url'), aad).toString('utf8');
