import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { deriveKey, openBytes, openText, sealBytes, sealText } from '../src/lib/seal.js';
import { LocalDiskVault, NoVault } from '../src/providers/vault.js';
import { TEST_PRIVATE_KEY } from './helpers.js';

const master = Buffer.from(TEST_PRIVATE_KEY, 'hex');
const ID = '018f0000-0000-7000-8000-000000000001';
const ID2 = '018f0000-0000-7000-8000-000000000002';
const SECRET_BYTES = Buffer.from('PASSPORT-PHOTO-BYTES passport number P1234567');

describe('locking small things (AES-256-GCM)', () => {
  const key = deriveKey(master, 'test');

  it('opens what it locked, and the locked text shows nothing', () => {
    const sealed = sealText(key, 'JBSWY3DPEHPK3PXP', 'staff:1');
    expect(sealed).not.toContain('JBSWY3DP');
    expect(openText(key, sealed, 'staff:1')).toBe('JBSWY3DPEHPK3PXP');
    expect(sealText(key, 'same', 'a')).not.toBe(sealText(key, 'same', 'a')); // a fresh random start every time
  });

  it('cannot be opened for another row, with another key, or after one byte was changed', () => {
    const sealed = sealBytes(key, Buffer.from('secret'), 'row:1');
    expect(() => openBytes(key, sealed, 'row:2')).toThrow(); // moved to another row
    expect(() => openBytes(deriveKey(master, 'other'), sealed, 'row:1')).toThrow(); // another purpose
    const changed = Buffer.from(sealed);
    changed[changed.length - 20] = changed[changed.length - 20]! ^ 1;
    expect(() => openBytes(key, changed, 'row:1')).toThrow();
    expect(() => openBytes(key, Buffer.alloc(5), 'row:1')).toThrow();
  });

  it('makes a different key for each purpose', () => {
    expect(deriveKey(master, 'wrap').equals(deriveKey(master, 'text:totp'))).toBe(false);
    expect(deriveKey(master, 'wrap').equals(deriveKey(master, 'wrap'))).toBe(true);
  });
});

describe('the private vault', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'bm-vault-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('saves a file locked, and gives the same bytes back', async () => {
    const vault = new LocalDiskVault(dir, master);
    const { wrappedKey, keyVersion } = await vault.put(ID, SECRET_BYTES);
    const onDisk = readFileSync(join(dir, `${ID}.bin`));
    expect(onDisk.includes(Buffer.from('PASSPORT'))).toBe(false);
    expect(onDisk.includes(Buffer.from('P1234567'))).toBe(false);
    expect(wrappedKey).not.toContain('PASSPORT');
    expect((await vault.get(ID, wrappedKey, keyVersion)).equals(SECRET_BYTES)).toBe(true);
  });

  it('gives every file a key of its own', async () => {
    const vault = new LocalDiskVault(dir, master);
    const a = await vault.put(ID, SECRET_BYTES);
    const b = await vault.put(ID2, SECRET_BYTES);
    expect(a.wrappedKey).not.toBe(b.wrappedKey);
    expect(readFileSync(join(dir, `${ID}.bin`)).equals(readFileSync(join(dir, `${ID2}.bin`)))).toBe(false);
    // the locked key of one file cannot open another file
    await expect(vault.get(ID2, a.wrappedKey, a.keyVersion)).rejects.toThrow();
  });

  it('is useless without the master key (a copy of the database and the folder is not enough)', async () => {
    const { wrappedKey, keyVersion } = await new LocalDiskVault(dir, master).put(ID, SECRET_BYTES);
    const wrongMaster = Buffer.alloc(32, 7);
    await expect(new LocalDiskVault(dir, wrongMaster).get(ID, wrappedKey, keyVersion)).rejects.toThrow();
  });

  it('notices a file that was changed on the disk', async () => {
    const vault = new LocalDiskVault(dir, master);
    const { wrappedKey, keyVersion } = await vault.put(ID, SECRET_BYTES);
    const file = join(dir, `${ID}.bin`);
    const bytes = readFileSync(file);
    bytes[20] = bytes[20]! ^ 1;
    writeFileSync(file, bytes);
    await expect(vault.get(ID, wrappedKey, keyVersion)).rejects.toThrow();
  });

  it('never overwrites a file, refuses unsafe names, and removes for good', async () => {
    const vault = new LocalDiskVault(dir, master);
    await vault.put(ID, SECRET_BYTES);
    await expect(vault.put(ID, Buffer.from('other'))).rejects.toThrow();
    await expect(vault.put('../../etc/passwd', Buffer.from('x'))).rejects.toThrow();
    await expect(vault.put('a'.repeat(36) + '.js', Buffer.from('x'))).rejects.toThrow();
    await vault.remove(ID);
    expect(readdirSync(dir)).toEqual([]);
    await vault.remove(ID); // a missing file is fine
  });

  it('locks small secrets for the database, each purpose with its own key, tied to one row', () => {
    const vault = new LocalDiskVault(dir, master);
    const sealed = vault.sealText('totp', 'JBSWY3DPEHPK3PXP', 'staff-1');
    expect(vault.openText('totp', sealed, 'staff-1')).toBe('JBSWY3DPEHPK3PXP');
    expect(() => vault.openText('code', sealed, 'staff-1')).toThrow();
    expect(() => vault.openText('totp', sealed, 'staff-2')).toThrow();
  });

  it('needs a 32-byte key, and the "off" vault saves nothing', async () => {
    expect(() => new LocalDiskVault(dir, Buffer.alloc(16))).toThrow();
    const off = new NoVault();
    await expect(off.put()).rejects.toThrow('switched off');
    await expect(off.get()).rejects.toThrow('switched off');
    expect(() => off.sealText()).toThrow('switched off');
    await off.remove();
  });
});

describe('the settings of the private store', () => {
  const base = { NODE_ENV: 'test', APP_SECRET: 'test-secret-test-secret-test-secret-1234' };

  it('are all OFF by default and need no key', () => {
    const c = loadConfig({ ...base });
    expect(c.features).toEqual({ verification: false, privateDocuments: false, companyChecks: false, references: false });
    expect(c.privateKey).toBeNull();
  });

  it('refuse to start when a private part is ON and there is no key', () => {
    for (const flag of ['FEATURE_PRIVATE_DOCUMENTS', 'FEATURE_VERIFICATION', 'FEATURE_COMPANY_CHECKS']) {
      expect(() => loadConfig({ ...base, [flag]: 'true' })).toThrow('PRIVATE_FILES_KEY is required');
    }
    // references send an SMS and keep no papers, so they do not need the store
    expect(() => loadConfig({ ...base, FEATURE_REFERENCES: 'true' })).not.toThrow();
  });

  it('accept a key as 64 hex letters or as base64, and refuse any other length', () => {
    expect(loadConfig({ ...base, FEATURE_VERIFICATION: 'true', PRIVATE_FILES_KEY: TEST_PRIVATE_KEY }).privateKey?.equals(master)).toBe(true);
    expect(loadConfig({ ...base, PRIVATE_FILES_KEY: master.toString('base64') }).privateKey?.equals(master)).toBe(true);
    expect(() => loadConfig({ ...base, PRIVATE_FILES_KEY: 'too-short' })).toThrow('32 random bytes');
    expect(() => loadConfig({ ...base, PRIVATE_FILES_KEY: Buffer.alloc(16).toString('base64') })).toThrow('32 random bytes');
  });

  it('refuse a key that is the same as APP_SECRET, and a private folder inside the public one', () => {
    const same = 'k'.repeat(32);
    expect(() => loadConfig({ NODE_ENV: 'test', APP_SECRET: same, PRIVATE_FILES_KEY: Buffer.from(same).toString('hex') })).toThrow('must not be the same as APP_SECRET');
    expect(() => loadConfig({ NODE_ENV: 'test', APP_SECRET: same, PRIVATE_FILES_KEY: TEST_PRIVATE_KEY })).not.toThrow();
    expect(() => loadConfig({ ...base, UPLOAD_DIR: '/srv/data/uploads', PRIVATE_DIR: '/srv/data/uploads/private' })).toThrow('different folder');
    expect(() => loadConfig({ ...base, UPLOAD_DIR: '/srv/data/uploads/x', PRIVATE_DIR: '/srv/data/uploads' })).toThrow('different folder');
    expect(() => loadConfig({ ...base, UPLOAD_DIR: '/srv/data/uploads', PRIVATE_DIR: '/srv/data/uploads' })).toThrow('different folder');
    expect(() => loadConfig({ ...base, UPLOAD_DIR: '/srv/data/uploads', PRIVATE_DIR: '/srv/data/private' })).not.toThrow();
  });
});
