import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Connection } from '../src/db/sql/connection.js';
import { createMigrationProvider, type SqlDialect } from '../src/db/sql/migrations.js';
import { TEST_DB, isPostgres } from './helpers.js';

/**
 * Migration 006 (@mentions) only adds a table and a column. Old people and old comments must stay exactly as they are,
 * every old person starts with "alerts from everyone", and the migration can be undone.
 * It runs on the database the tests use: SQLite in memory by default, or PostgreSQL when TEST_DATABASE_URL is set.
 */
const dialect: SqlDialect = isPostgres ? 'postgres' : 'sqlite';
const schemaName = `bm_mig_${Math.random().toString(16).slice(2, 10)}`;
let conn: Connection;
let migrator: Migrator;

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
  migrator = new Migrator({ db: conn.kysely, provider: createMigrationProvider(dialect) });
});
afterAll(async () => {
  await conn.close();
  if (isPostgres) await admin(`DROP SCHEMA ${schemaName} CASCADE`);
});

const now = '2026-01-01T10:00:00.000Z';
const U1 = '018f0000-0000-7000-8000-000000000001';
const U2 = '018f0000-0000-7000-8000-000000000002';
const P1 = '018f0000-0000-7000-8000-0000000000a1';
const R1 = '018f0000-0000-7000-8000-0000000000b1';

async function exists(table: string, column?: string): Promise<boolean> {
  const db = conn.kysely;
  if (dialect === 'sqlite') {
    const rows = await sql<{ name: string }>`select name from pragma_table_info(${table})`.execute(db);
    return column ? rows.rows.some((r) => r.name === column) : rows.rows.length > 0;
  }
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from information_schema.columns
    where table_schema = ${schemaName} and table_name = ${table} ${column ? sql`and column_name = ${column}` : sql``}`.execute(db);
  return (rows.rows[0]?.n ?? 0) > 0;
}

describe('migration 006: @mentions', () => {
  it('adds the table and the setting, and keeps the old people and comments', async () => {
    expect((await migrator.migrateTo('005_video_size')).error).toBeUndefined();
    const db = conn.kysely;
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U1}, 'h1', 'PT', ${now}, ${now})`.execute(db);
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U2}, 'h2', 'PT', ${now}, ${now})`.execute(db);
    await sql`insert into posts (id, author_id, kind, text, audience, created_at, updated_at) values (${P1}, ${U1}, 'post', 'hi', 'public', ${now}, ${now})`.execute(db);
    await sql`insert into replies (id, post_id, author_id, text, created_at) values (${R1}, ${P1}, ${U2}, 'old comment', ${now})`.execute(db);
    expect(await exists('reply_mentions')).toBe(false);
    expect(await exists('users', 'mention_alerts')).toBe(false);

    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    expect(await exists('reply_mentions')).toBe(true);
    expect(await exists('users', 'mention_alerts')).toBe(true);
    const people = await sql<{ id: string; mentionAlerts: string }>`select id, mention_alerts from users order by id`.execute(db);
    expect(people.rows).toEqual([
      { id: U1, mentionAlerts: 'everyone' },
      { id: U2, mentionAlerts: 'everyone' },
    ]);
    const comments = await sql<{ text: string }>`select text from replies`.execute(db);
    expect(comments.rows).toEqual([{ text: 'old comment' }]);
  });

  it('refuses a setting that is not one of the three, and a place that makes no sense', async () => {
    const db = conn.kysely;
    await expect(sql`update users set mention_alerts = 'sometimes' where id = ${U1}`.execute(db)).rejects.toThrow();
    await sql`update users set mention_alerts = 'off' where id = ${U1}`.execute(db);
    await sql`insert into reply_mentions (reply_id, user_id, place_start, place_length) values (${R1}, ${U1}, 4, 11)`.execute(db);
    await expect(sql`insert into reply_mentions (reply_id, user_id, place_start, place_length) values (${R1}, ${U2}, -1, 11)`.execute(db)).rejects.toThrow();
    await expect(sql`insert into reply_mentions (reply_id, user_id, place_start, place_length) values (${R1}, ${U2}, 0, 1)`.execute(db)).rejects.toThrow();
    // Two mentions cannot start at the same place of one comment.
    await expect(sql`insert into reply_mentions (reply_id, user_id, place_start, place_length) values (${R1}, ${U2}, 4, 5)`.execute(db)).rejects.toThrow();
  });

  it('removes the mentions together with their comment', async () => {
    const db = conn.kysely;
    await sql`delete from replies where id = ${R1}`.execute(db);
    const rows = await sql<{ n: number }>`select count(*) as n from reply_mentions`.execute(db);
    expect(Number(rows.rows[0]?.n)).toBe(0);
  });

  it('can be undone without losing the people', async () => {
    expect((await migrator.migrateTo('005_video_size')).error).toBeUndefined();
    expect(await exists('reply_mentions')).toBe(false);
    expect(await exists('users', 'mention_alerts')).toBe(false);
    const people = await sql<{ n: number }>`select count(*) as n from users`.execute(conn.kysely);
    expect(Number(people.rows[0]?.n)).toBe(2);
    // And it can be done again.
    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    expect(await exists('users', 'mention_alerts')).toBe(true);
  });
});
