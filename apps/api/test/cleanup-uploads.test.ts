import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, migrateToLatest, type Connection } from '../src/db/sql/connection.js';
import type { SqlDialect } from '../src/db/sql/migrations.js';
import { FILE_REFERENCES, NOT_FILE_REFERENCES } from '../src/db/sql/repos/uploads.js';
import { cleanupUploads } from '../src/lib/cleanup-uploads.js';
import { befriend, createTestApp, isPostgres, signUp, TEST_DB, uploadImage, type Person, type TestApp } from './helpers.js';

const onDisk = (t: TestApp, url: string) => existsSync(join(t.deps.config.uploadDir, url.replace(/^\/uploads\//, '')));
const afterHours = (hours: number) => new Date(Date.now() + hours * 3600_000);
const unusedNow = async (t: TestApp, hours = 25) => (await t.deps.db.uploads.unusedBefore(afterHours(hours).toISOString(), null, 100)).map((r) => r.url);

describe('removing photos and videos that nobody used', () => {
  let t: TestApp;
  let a: Person;
  let b: Person;
  let c: Person;
  const files: Record<string, string> = {};

  beforeAll(async () => {
    t = await createTestApp();
    a = await signUp(t);
    b = await signUp(t);
    c = await signUp(t);
    await befriend(a, b);
    await befriend(a, c);
    for (const name of ['unused', 'inPost', 'avatar', 'cover', 'story', 'chatPhoto', 'groupPhoto']) files[name] = await uploadImage(t, a);
    expect((await a.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'with a photo', media: [{ type: 'image', url: files.inPost }] })).status).toBe(201);
    expect((await a.call('PATCH', '/v1/me', { avatarUrl: files.avatar, coverUrl: files.cover })).status).toBe(200);
    expect((await a.call('POST', '/v1/stories', { mediaUrl: files.story, caption: '', audience: 'friends' })).status).toBe(201);
    const chat = (await a.call('POST', '/v1/chats/direct', { userId: b.id })).json;
    expect((await a.call('POST', `/v1/chats/${chat.id}/messages`, { type: 'photo', mediaUrl: files.chatPhoto })).status).toBe(201);
    expect((await a.call('POST', '/v1/chats/group', { name: 'Photo group', memberIds: [b.id, c.id], photoUrl: files.groupPhoto })).status).toBe(201);
  });
  afterAll(async () => {
    await t.close();
  });

  it('finds ONLY the file that no post, story, profile or chat uses', async () => {
    expect(await unusedNow(t)).toEqual([files.unused]);
  });

  it('removes nothing that is still new (a person may still be writing their post)', async () => {
    expect(await cleanupUploads(t.deps)).toEqual({ found: 0, removed: 0, failed: 0 });
    expect(onDisk(t, files.unused!)).toBe(true);
  });

  it('a dry run only counts, and tells counts only (no file names)', async () => {
    const lines: string[] = [];
    const result = await cleanupUploads(t.deps, { now: afterHours(25), dryRun: true, log: (l) => lines.push(l) });
    expect(result).toEqual({ found: 1, removed: 0, failed: 0 });
    expect(onDisk(t, files.unused!)).toBe(true);
    expect(lines.join(' ')).not.toMatch(/[a-f0-9]{32}|uploads\//);
    expect(lines.join(' ')).toContain('Dry run');
  });

  it('removes the unused file and its record, and keeps every file that is used', async () => {
    const result = await cleanupUploads(t.deps, { now: afterHours(25) });
    expect(result).toEqual({ found: 1, removed: 1, failed: 0 });
    expect(onDisk(t, files.unused!)).toBe(false);
    for (const name of ['inPost', 'avatar', 'cover', 'story', 'chatPhoto', 'groupPhoto']) expect(onDisk(t, files[name]!), name).toBe(true);
    expect(await t.deps.db.uploads.ownedBy(a.id, [files.unused!, files.inPost!]).then((s) => [...s])).toEqual([files.inPost]); // the record is gone too
    // the same person can no longer attach the removed file, with a clear refusal
    const again = await a.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'again', media: [{ type: 'image', url: files.unused }] });
    expect(again.status).toBe(422);
    expect(again.json.error.code).toBe('bad_media');
    // and a second run has nothing left
    expect(await cleanupUploads(t.deps, { now: afterHours(25) })).toEqual({ found: 0, removed: 0, failed: 0 });
  });

  it('a file that was replaced (an old profile picture) is cleaned up like any other unused file', async () => {
    const newer = await uploadImage(t, a);
    const old = files.avatar!;
    expect((await a.call('PATCH', '/v1/me', { avatarUrl: newer })).status).toBe(200);
    expect(await unusedNow(t)).toEqual([old]);
    expect((await cleanupUploads(t.deps, { now: afterHours(25) })).removed).toBe(1);
    expect(onDisk(t, old)).toBe(false);
    expect(onDisk(t, newer)).toBe(true);
  });

  it('a file that is attached just before it is removed is kept (the check is repeated inside the delete)', async () => {
    const late = await uploadImage(t, a);
    const [row] = await t.deps.db.uploads.unusedBefore(afterHours(25).toISOString(), null, 100);
    expect(row?.url).toBe(late);
    expect((await a.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'just in time', media: [{ type: 'image', url: late }] })).status).toBe(201);
    expect(await t.deps.db.uploads.removeIfUnused(row!.id)).toBe(false); // somebody used it a moment ago
    expect(onDisk(t, late)).toBe(true);
  });

  it('removes at most `maxFiles` per run, and continues next time', async () => {
    const extra = [await uploadImage(t, a), await uploadImage(t, a), await uploadImage(t, a)];
    expect(await cleanupUploads(t.deps, { now: afterHours(25), maxFiles: 2 })).toMatchObject({ found: 2, removed: 2 });
    expect(await cleanupUploads(t.deps, { now: afterHours(25), maxFiles: 2 })).toMatchObject({ found: 1, removed: 1 });
    for (const url of extra) expect(onDisk(t, url)).toBe(false);
  });

  it('counts a file that could not be deleted from disk, and does not stop', async () => {
    const stuck = await uploadImage(t, a);
    const broken = { ...t.deps, storage: { put: t.deps.storage.put.bind(t.deps.storage), remove: async () => { throw new Error('disk full'); } } };
    expect(await cleanupUploads(broken, { now: afterHours(25) })).toEqual({ found: 1, removed: 0, failed: 1 });
    expect(onDisk(t, stuck)).toBe(true); // the file stays on disk; only its record was removed
  });

  it('can be switched off with UPLOAD_CLEANUP_HOURS=0, and can be told another age for one run', async () => {
    const off = await createTestApp({ UPLOAD_CLEANUP_HOURS: '0' });
    try {
      const p = await signUp(off);
      const url = await uploadImage(off, p);
      expect(await cleanupUploads(off.deps, { now: afterHours(500) })).toEqual({ found: 0, removed: 0, failed: 0 });
      expect(onDisk(off, url)).toBe(true);
      // one run with an age given by staff still works
      expect(await cleanupUploads(off.deps, { hours: 1, now: afterHours(2) })).toMatchObject({ removed: 1 });
      expect(onDisk(off, url)).toBe(false);
    } finally {
      await off.close();
    }
  });
});

/**
 * THE SAFETY NET. The clean-up deletes a file when no column points to it. If a new table is added that stores a file address
 * (a private document, a company logo...) and nobody adds it to FILE_REFERENCES, the clean-up would delete files that are in use.
 * This test reads the REAL tables and fails until every column that looks like a file address is listed.
 */
describe('the clean-up knows every column that holds a file address', () => {
  const dialect: SqlDialect = isPostgres ? 'postgres' : 'sqlite';
  const schemaName = `bm_files_${Math.random().toString(16).slice(2, 10)}`;
  let conn: Connection;

  async function admin(query: string) {
    const client = new pg.Client({ connectionString: TEST_DB });
    await client.connect();
    try {
      await client.query(query);
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    let url = 'sqlite::memory:';
    if (isPostgres) {
      await admin(`CREATE SCHEMA ${schemaName}`);
      url = `${TEST_DB}${TEST_DB.includes('?') ? '&' : '?'}options=-c%20search_path%3D${schemaName}`;
    }
    conn = connect(url);
    await migrateToLatest(conn.kysely, dialect);
  });
  afterAll(async () => {
    await conn.close();
    if (isPostgres) await admin(`DROP SCHEMA ${schemaName} CASCADE`);
  });

  async function allColumns(): Promise<Array<{ table: string; column: string }>> {
    if (dialect === 'postgres') {
      const r = await sql<{ table: string; column: string }>`select table_name as "table", column_name as "column" from information_schema.columns where table_schema = ${schemaName}`.execute(conn.kysely);
      return r.rows;
    }
    const tables = await sql<{ name: string }>`select name from sqlite_master where type = 'table' and name not like 'sqlite_%'`.execute(conn.kysely);
    const out: Array<{ table: string; column: string }> = [];
    for (const { name } of tables.rows) {
      const cols = await sql<{ name: string }>`select name from pragma_table_info(${name})`.execute(conn.kysely);
      for (const c of cols.rows) out.push({ table: name, column: c.name });
    }
    return out;
  }

  const LOOKS_LIKE_A_FILE = /(^|_)(url|urls|photo|media|file|image|images|document|documents|attachment|avatar|cover|logo|picture)(_|$)/;
  const key = (r: { table: string; column: string }) => `${r.table}.${r.column}`;

  it('every column that looks like a file address is listed (as a file reference, or as "not a file")', async () => {
    const known = new Set([...FILE_REFERENCES, ...NOT_FILE_REFERENCES].map(key));
    const unknown = (await allColumns()).filter((c) => LOOKS_LIKE_A_FILE.test(c.column) && !known.has(key(c))).map(key);
    expect(unknown, 'Add these columns to FILE_REFERENCES in db/sql/repos/uploads.ts (or to NOT_FILE_REFERENCES if they are not uploaded files)').toEqual([]);
  });

  it('every listed column really exists (a renamed column must not silently stop protecting its files)', async () => {
    const real = new Set((await allColumns()).map(key));
    for (const r of [...FILE_REFERENCES, ...NOT_FILE_REFERENCES]) expect(real.has(key(r)), key(r)).toBe(true);
  });

  it('a file address is never listed twice, and the two lists do not overlap', () => {
    const keys = [...FILE_REFERENCES, ...NOT_FILE_REFERENCES].map(key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
