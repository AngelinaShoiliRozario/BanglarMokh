import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Connection } from '../src/db/sql/connection.js';
import { createMigrationProvider } from '../src/db/sql/migrations.js';

/** Migration 005 only adds a column for the video length. Old uploads must stay as they are. */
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
const columnsOfUploads = async () => (await sql<{ name: string }>`select name from pragma_table_info('uploads')`.execute(conn.kysely)).rows.map((c) => c.name);

describe('migration 005: the length of a video', () => {
  it('adds the column and keeps the old uploads', async () => {
    expect((await migrator.migrateTo('004_media_and_branching')).error).toBeUndefined();
    const db = conn.kysely;
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values ('u1', 'h1', 'PT', ${now}, ${now})`.execute(db);
    await sql`insert into uploads (id, owner_id, kind, url, bytes, created_at) values ('up1', 'u1', 'video', '/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.mp4', 1000, ${now})`.execute(db);
    expect(await columnsOfUploads()).not.toContain('duration_sec');

    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    expect(await columnsOfUploads()).toContain('duration_sec');
    const row = await sql<{ id: string; durationSec: number | null }>`select id, duration_sec from uploads where id = 'up1'`.execute(db);
    expect(row.rows).toEqual([{ id: 'up1', durationSec: null }]);
  });

  it('can be undone without losing the upload', async () => {
    expect((await migrator.migrateTo('004_media_and_branching')).error).toBeUndefined();
    expect(await columnsOfUploads()).not.toContain('duration_sec');
    const row = await sql<{ n: number }>`select count(*) as n from uploads`.execute(conn.kysely);
    expect(row.rows[0]?.n).toBe(1);
  });
});
