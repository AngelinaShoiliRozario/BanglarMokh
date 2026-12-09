import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deriveKey, openBytes, openText, sealBytes, sealText } from '../lib/seal.js';
import { randomBytes } from 'node:crypto';

/** The small secrets that live in the database, each with its own key. */
export type SecretPurpose = 'totp' | 'code' | 'number';

/**
 * The private place for papers (passport, residence card, selfie ...). Rules:
 *  - every file is locked with a NEW key of its own (AES-256-GCM),
 *  - that key is locked again with the master key (PRIVATE_FILES_KEY), and only the locked key goes in the database,
 *  - the master key lives in the server settings, apart from the database and apart from the files, so a copy of the database
 *    or of the folder alone is not enough to read anything,
 *  - nothing here is ever served from /uploads.
 */
export interface Vault {
  /** Lock and save a file. Returns what the database must keep: the file's own key, locked with the master key. */
  put(fileId: string, data: Buffer): Promise<{ wrappedKey: string; keyVersion: number }>;
  /** Read and unlock a file. Throws when the file is missing or was changed. */
  get(fileId: string, wrappedKey: string, keyVersion: number): Promise<Buffer>;
  /** Delete a file for good. A missing file is not an error. */
  remove(fileId: string): Promise<void>;
  /** Lock a small text for the database (the authenticator secret of a staff member, an access code, a document number). */
  sealText(purpose: SecretPurpose, plain: string, aad: string): string;
  openText(purpose: SecretPurpose, sealed: string, aad: string): string;
}

const SAFE_ID = /^[0-9a-f-]{36}$/;
const KEY_VERSION = 1;

export class LocalDiskVault implements Vault {
  constructor(
    private readonly dir: string,
    private readonly master: Buffer,
  ) {
    if (master.length !== 32) throw new Error('The private files key must be 32 bytes');
  }

  private path(fileId: string): string {
    if (!SAFE_ID.test(fileId)) throw new Error('Unsafe file id');
    return join(this.dir, `${fileId}.bin`);
  }

  async put(fileId: string, data: Buffer): Promise<{ wrappedKey: string; keyVersion: number }> {
    const dataKey = randomBytes(32);
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await writeFile(this.path(fileId), sealBytes(dataKey, data, `file:${fileId}`), { flag: 'wx', mode: 0o600 }); // wx: never overwrite
    return { wrappedKey: sealBytes(deriveKey(this.master, 'wrap'), dataKey, `key:${fileId}`).toString('base64url'), keyVersion: KEY_VERSION };
  }

  async get(fileId: string, wrappedKey: string, keyVersion: number): Promise<Buffer> {
    if (keyVersion !== KEY_VERSION) throw new Error('Unknown key version');
    const dataKey = openBytes(deriveKey(this.master, 'wrap'), Buffer.from(wrappedKey, 'base64url'), `key:${fileId}`);
    return openBytes(dataKey, await readFile(this.path(fileId)), `file:${fileId}`);
  }

  async remove(fileId: string): Promise<void> {
    await rm(this.path(fileId), { force: true });
  }

  sealText(purpose: SecretPurpose, plain: string, aad: string): string {
    return sealText(deriveKey(this.master, `text:${purpose}`), plain, aad);
  }

  openText(purpose: SecretPurpose, sealed: string, aad: string): string {
    return openText(deriveKey(this.master, `text:${purpose}`), sealed, aad);
  }
}

/** Used while every private part is switched off: nothing can be saved or read. */
export class NoVault implements Vault {
  private fail(): never {
    throw new Error('The private file store is switched off (set PRIVATE_FILES_KEY and a FEATURE_ switch)');
  }
  put(): Promise<never> {
    return Promise.reject(new Error('The private file store is switched off'));
  }
  get(): Promise<never> {
    return Promise.reject(new Error('The private file store is switched off'));
  }
  async remove(): Promise<void> {
    /* nothing was ever saved */
  }
  sealText(): never {
    return this.fail();
  }
  openText(): never {
    return this.fail();
  }
}
