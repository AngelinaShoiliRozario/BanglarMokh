import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Connection } from '../src/db/sql/connection.js';
import { createMigrationProvider, type SqlDialect } from '../src/db/sql/migrations.js';
import { TEST_DB, isPostgres } from './helpers.js';

/**
 * Migration 008 (the work card, work history, training, private CV links and the QR page) only adds columns and tables. Every old
 * person stays, gets safe defaults (nothing is open to work, the work card is for friends only), and it can be undone.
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
const later = '2026-02-01T10:00:00.000Z';
const id = (n: number) => `018f0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const [U1, U2] = [id(1), id(2)];
const [W1, T1, L1, L2] = [id(11), id(12), id(13), id(14)];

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

async function count(table: string, where: ReturnType<typeof sql>): Promise<number> {
  const r = await sql<{ n: number }>`select count(*) as n from ${sql.table(table)} where ${where}`.execute(conn.kysely);
  return Number(r.rows[0]?.n ?? 0);
}

describe('migration 008: work card, work history, training, CV links and the QR page', () => {
  it('keeps every old person and gives the new columns safe defaults', async () => {
    expect((await migrator.migrateTo('007_tags_and_search')).error).toBeUndefined();
    const db = conn.kysely;
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U1}, 'h1', 'PT', ${now}, ${now})`.execute(db);
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U2}, 'h2', 'BD', ${now}, ${now})`.execute(db);

    expect(await exists('work_history')).toBe(false);
    expect(await exists('users', 'trade')).toBe(false);

    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    for (const t of ['work_history', 'trainings', 'cv_links', 'trust_pages']) expect(await exists(t)).toBe(true);
    for (const c of ['trade', 'skills', 'languages', 'open_to_work', 'open_from', 'open_audience', 'work_visibility']) expect(await exists('users', c)).toBe(true);

    const rows = await sql<{ id: string; trade: string | null; skills: string; languages: string; openToWork: number; openFrom: string | null; openAudience: string; workVisibility: string }>`
      select id, trade, skills, languages, open_to_work, open_from, open_audience, work_visibility from users order by phone_hash`.execute(db);
    expect(rows.rows).toHaveLength(2);
    for (const r of rows.rows) {
      // nothing is shown that nobody chose: not open to work, "employers" only if they ever switch it on, and the card is for friends
      expect({ ...r, openToWork: Number(r.openToWork) }).toMatchObject({
        trade: null,
        skills: '[]',
        languages: '[]',
        openToWork: 0,
        openFrom: null,
        openAudience: 'employers',
        workVisibility: 'friends',
      });
    }
  });

  it('refuses wrong values, keeps link secrets unique, and removes everything of a person together with the person', async () => {
    const db = conn.kysely;
    await expect(sql`update users set open_audience = 'all' where id = ${U1}`.execute(db)).rejects.toThrow();
    await expect(sql`update users set work_visibility = 'public' where id = ${U1}`.execute(db)).rejects.toThrow();
    await expect(sql`update users set open_to_work = 2 where id = ${U1}`.execute(db)).rejects.toThrow();

    await sql`insert into work_history (id, user_id, title, employer, start_month, created_at, updated_at) values (${W1}, ${U2}, 'Cook', 'Cafe', '2024-03', ${now}, ${now})`.execute(db);
    await sql`insert into trainings (id, user_id, kind, title, created_at, updated_at) values (${T1}, ${U2}, 'licence', 'Driving licence B', ${now}, ${now})`.execute(db);
    await expect(sql`insert into trainings (id, user_id, kind, title, created_at, updated_at) values (${id(15)}, ${U2}, 'other', 'x', ${now}, ${now})`.execute(db)).rejects.toThrow();
    await sql`insert into cv_links (id, user_id, token_hash, lang, created_at, expires_at) values (${L1}, ${U2}, 'hash-one', 'pt', ${now}, ${later})`.execute(db);
    await expect(sql`insert into cv_links (id, user_id, token_hash, lang, created_at, expires_at) values (${L2}, ${U2}, 'hash-one', 'pt', ${now}, ${later})`.execute(db)).rejects.toThrow(); // one secret = one link
    await expect(sql`insert into cv_links (id, user_id, token_hash, lang, created_at, expires_at) values (${L2}, ${U2}, 'hash-two', 'xx', ${now}, ${later})`.execute(db)).rejects.toThrow(); // only pt, en, bn
    await expect(sql`insert into cv_links (id, user_id, token_hash, lang, show_photo, created_at, expires_at) values (${L2}, ${U2}, 'hash-two', 'en', 2, ${now}, ${later})`.execute(db)).rejects.toThrow();
    // a new link shows no photo, shows the tick, no phone, and has been opened 0 times
    const link = await sql<{ showPhoto: number; showTick: number; phone: string | null; opens: number; stoppedAt: string | null }>`
      select show_photo, show_tick, phone, opens, stopped_at from cv_links where id = ${L1}`.execute(db);
    expect(link.rows[0]).toMatchObject({ phone: null, stoppedAt: null });
    expect([Number(link.rows[0]?.showPhoto), Number(link.rows[0]?.showTick), Number(link.rows[0]?.opens)]).toEqual([0, 1, 0]);

    await sql`insert into trust_pages (user_id, code, created_at) values (${U2}, 'code-one', ${now})`.execute(db);
    await expect(sql`insert into trust_pages (user_id, code, created_at) values (${U1}, 'code-one', ${now})`.execute(db)).rejects.toThrow(); // a code belongs to one person

    // deleting a person removes their jobs, training, links and QR page (the "Delete account" promise)
    await sql`delete from users where id = ${U2}`.execute(db);
    expect(await count('work_history', sql`user_id = ${U2}`)).toBe(0);
    expect(await count('trainings', sql`user_id = ${U2}`)).toBe(0);
    expect(await count('cv_links', sql`user_id = ${U2}`)).toBe(0);
    expect(await count('trust_pages', sql`user_id = ${U2}`)).toBe(0);
  });

  it('can be undone without losing people, and done again', async () => {
    expect((await migrator.migrateTo('007_tags_and_search')).error).toBeUndefined();
    for (const t of ['work_history', 'trainings', 'cv_links', 'trust_pages']) expect(await exists(t)).toBe(false);
    for (const c of ['trade', 'skills', 'languages', 'open_to_work', 'open_from', 'open_audience', 'work_visibility']) expect(await exists('users', c)).toBe(false);
    expect(await count('users', sql`id = ${U1}`)).toBe(1);
    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    expect(await exists('cv_links')).toBe(true);
    expect(await count('users', sql`id = ${U1}`)).toBe(1);
  });
});
