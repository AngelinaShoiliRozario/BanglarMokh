import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Connection } from '../src/db/sql/connection.js';
import { createMigrationProvider } from '../src/db/sql/migrations.js';

/**
 * Migration 004 moves the single picture of every old post into the new post_media table.
 * This test builds a database exactly as it was before (migrations 001-003), adds an old post, and upgrades it.
 * It runs on SQLite. (The same SQL runs on PostgreSQL: see the TEST_DATABASE_URL option of the other tests.)
 */
let conn: Connection;
let migrator: Migrator;

beforeAll(async () => {
  conn = connect('sqlite::memory:');
  migrator = new Migrator({ db: conn.kysely, provider: createMigrationProvider('sqlite') });
});
afterAll(async () => {
  await conn.close();
});

const now = '2026-01-01T10:00:00.000Z';

describe('migration 004: many pictures and branching comments', () => {
  it('keeps the picture of an old post, and gives old comments level 0', async () => {
    const before = await migrator.migrateTo('003_jobs_services');
    expect(before.error).toBeUndefined();

    // A database as it was before this change: raw SQL, because the new code no longer knows the old columns.
    const db = conn.kysely;
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values ('u1', 'h1', 'PT', ${now}, ${now})`.execute(db);
    await sql`
      insert into posts (id, author_id, kind, text, audience, media_type, media_url, media_duration_sec, created_at, updated_at)
      values ('p-photo', 'u1', 'post', 'with a photo', 'public', 'image', '/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp', null, ${now}, ${now}),
             ('p-video', 'u1', 'post', 'with a video', 'public', 'video', '/uploads/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4', 12, ${now}, ${now}),
             ('p-text', 'u1', 'post', 'only words', 'public', null, null, null, ${now}, ${now})
    `.execute(db);
    await sql`insert into replies (id, post_id, author_id, text, created_at) values ('r-old', 'p-text', 'u1', 'an old comment', ${now})`.execute(db);

    const up = await migrator.migrateToLatest();
    expect(up.error).toBeUndefined();

    // (The database helper turns column names into camelCase, so post_id comes back as postId.)
    const media = await sql<{ postId: string; position: number; type: string; url: string; durationSec: number | null }>`
      select post_id, position, type, url, duration_sec from post_media order by post_id
    `.execute(db);
    expect(media.rows).toEqual([
      { postId: 'p-photo', position: 0, type: 'image', url: '/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp', durationSec: null },
      { postId: 'p-video', position: 0, type: 'video', url: '/uploads/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4', durationSec: 12 },
    ]);

    // The three old columns are gone, so there is one place that says what a post shows.
    const columns = (await sql<{ name: string }>`select name from pragma_table_info('posts')`.execute(db)).rows.map((c) => c.name);
    expect(columns).not.toContain('media_type');
    expect(columns).not.toContain('media_url');
    expect(columns).not.toContain('media_duration_sec');

    const reply = await sql<{ parentId: string | null; depth: number }>`select parent_id, depth from replies where id = 'r-old'`.execute(db);
    expect(reply.rows).toEqual([{ parentId: null, depth: 0 }]);
  });

  it('refuses a post with eleven pictures, and a picture that is neither image nor video', async () => {
    const db = conn.kysely;
    await expect(sql`insert into post_media (post_id, position, type, url) values ('p-text', 10, 'image', '/uploads/x.webp')`.execute(db)).rejects.toThrow();
    await expect(sql`insert into post_media (post_id, position, type, url) values ('p-text', 0, 'audio', '/uploads/x.m4a')`.execute(db)).rejects.toThrow();
    await expect(sql`insert into post_media (post_id, position, type, url) values ('p-photo', 0, 'image', '/uploads/y.webp')`.execute(db)).rejects.toThrow(); // position taken
  });

  it('deletes the pictures together with their post', async () => {
    const db = conn.kysely;
    await sql`delete from posts where id = 'p-photo'`.execute(db);
    const left = await sql<{ n: number }>`select count(*) as n from post_media where post_id = 'p-photo'`.execute(db);
    expect(left.rows[0]?.n).toBe(0);
  });

  it('can be undone: the first picture goes back into the old columns', async () => {
    // Back to the state before migration 004 (this also undoes the newer migration 005 on the way).
    const down = await migrator.migrateTo('003_jobs_services');
    expect(down.error).toBeUndefined();
    const db = conn.kysely;
    const row = await sql<{ mediaType: string | null; mediaUrl: string | null; mediaDurationSec: number | null }>`
      select media_type, media_url, media_duration_sec from posts where id = 'p-video'
    `.execute(db);
    expect(row.rows).toEqual([{ mediaType: 'video', mediaUrl: '/uploads/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4', mediaDurationSec: 12 }]);
    const tables = (await sql<{ name: string }>`select name from sqlite_master where type = 'table' and name = 'post_media'`.execute(db)).rows;
    expect(tables).toEqual([]);
  });
});
