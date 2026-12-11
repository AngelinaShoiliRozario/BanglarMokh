import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Connection } from '../src/db/sql/connection.js';
import { createMigrationProvider, type SqlDialect } from '../src/db/sql/migrations.js';
import { TEST_DB, isPostgres } from './helpers.js';

/**
 * Migration 007 (hashtags and search) only adds tables and columns. Old posts keep their words and their topic, each old topic becomes a
 * tag, every old post with a topic gets its tag, old posts and old jobs get their search text and monthly pay, and it can be undone.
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
const id = (n: number) => `018f0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const U1 = id(1);
const [P1, P2, P3, P4, P5, P6, P7] = [id(11), id(12), id(13), id(14), id(15), id(16), id(17)];
const C1 = id(21);
const [J1, J2, J3, J4] = [id(31), id(32), id(33), id(34)];
const BANGLA_TEXT = `${String.fromCodePoint(0x0986, 0x09ae, 0x09be, 0x09b0)} ${String.fromCodePoint(0x09ac, 0x09be, 0x0982, 0x09b2, 0x09be)} ${String.fromCodePoint(0x0995, 0x09be, 0x099c)}`;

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

describe('migration 007: hashtags and search', () => {
  it('turns old topics into tags, fills in search text and monthly pay, and keeps every old row', async () => {
    expect((await migrator.migrateTo('006_mentions')).error).toBeUndefined();
    const db = conn.kysely;
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U1}, 'h1', 'PT', ${now}, ${now})`.execute(db);
    const post = (pid: string, text: string, topic: string | null, at = now) =>
      sql`insert into posts (id, author_id, kind, text, topic, audience, created_at, updated_at) values (${pid}, ${U1}, 'post', ${text}, ${topic}, 'public', ${at}, ${at})`.execute(db);
    await post(P1, 'Need a flat in Lisbon, Ação!', 'housing', '2026-01-01T10:00:01.000Z');
    await post(P2, 'Second flat question', 'housing', '2026-01-01T10:00:02.000Z');
    await post(P3, 'Where is a doctor?', 'health', '2026-01-01T10:00:03.000Z');
    await post(P4, 'No topic here', null);
    await post(P5, '', null); // a photo-only post has no words
    await post(P6, '   ', null); // only spaces: must not make the migration loop forever
    await post(P7, BANGLA_TEXT, null);
    await sql`insert into companies (id, owner_id, name, city, about, created_at, updated_at) values (${C1}, ${U1}, 'Farm Lda', 'Alentejo', 'Farm', ${now}, ${now})`.execute(db);
    const job = (jid: string, salary: string) =>
      sql`insert into jobs (id, company_id, title, city, location, category, salary, accommodation, perks, language, status, created_at, updated_at)
          values (${jid}, ${C1}, 'Picker', 'Alentejo', 'Odemira', 'agriculture', ${salary}, 'shared', '[]', 'Basic', 'active', ${now}, ${now})`.execute(db);
    await job(J1, '€1,150 / month');
    await job(J2, '€7.50/hour');
    await job(J3, '1.150€ por mês');
    await job(J4, 'to be agreed');

    expect(await exists('tags')).toBe(false);
    expect(await exists('posts', 'search_text')).toBe(false);
    expect(await exists('jobs', 'pay_month')).toBe(false);

    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    expect(await exists('tags')).toBe(true);
    expect(await exists('post_tags')).toBe(true);
    expect(await exists('posts', 'search_text')).toBe(true);
    expect(await exists('jobs', 'pay_month')).toBe(true);

    // each old topic is a tag, once, in the same word
    const tags = await sql<{ name: string; label: string; hidden: number }>`select name, label, hidden from tags order by name`.execute(db);
    expect(tags.rows.map((r) => ({ ...r, hidden: Number(r.hidden) }))).toEqual([
      { name: 'health', label: 'health', hidden: 0 },
      { name: 'housing', label: 'housing', hidden: 0 },
    ]);
    // each old post with a topic has its tag, and the old topic column is still there for old apps
    const links = await sql<{ postId: string; name: string; position: number; createdAt: string }>`
      select pt.post_id, t.name, pt.position, pt.created_at from post_tags pt join tags t on t.id = pt.tag_id order by pt.post_id`.execute(db);
    expect(links.rows.map((r) => ({ postId: r.postId, name: r.name, position: Number(r.position), createdAt: r.createdAt }))).toEqual([
      { postId: P1, name: 'housing', position: 0, createdAt: '2026-01-01T10:00:01.000Z' },
      { postId: P2, name: 'housing', position: 0, createdAt: '2026-01-01T10:00:02.000Z' },
      { postId: P3, name: 'health', position: 0, createdAt: '2026-01-01T10:00:03.000Z' },
    ]);
    const topics = await sql<{ id: string; topic: string | null }>`select id, topic from posts order by id`.execute(db);
    expect(topics.rows.map((r) => r.topic)).toEqual(['housing', 'housing', 'health', null, null, null, null]);

    // search text: lower case, no accents on Latin letters, Bangla untouched, empty stays empty, spaces-only becomes one space
    const texts = await sql<{ id: string; text: string; searchText: string }>`select id, text, search_text from posts order by id`.execute(db);
    const byId = new Map(texts.rows.map((r) => [r.id, r]));
    expect(byId.get(P1)?.searchText).toBe('need a flat in lisbon, acao!');
    expect(byId.get(P1)?.text).toBe('Need a flat in Lisbon, Ação!'); // the words people wrote are untouched
    expect(byId.get(P4)?.searchText).toBe('no topic here');
    expect(byId.get(P5)?.searchText).toBe('');
    expect(byId.get(P6)?.searchText).toBe(' ');
    expect(byId.get(P7)?.searchText).toBe(BANGLA_TEXT);

    // monthly pay is only filled when the text clearly says a pay per month
    const pay = await sql<{ id: string; payMonth: number | null }>`select id, pay_month from jobs order by id`.execute(db);
    expect(pay.rows.map((r) => (r.payMonth === null ? null : Number(r.payMonth)))).toEqual([1150, null, 1150, null]);
    const people = await sql<{ n: number }>`select count(*) as n from users`.execute(db);
    expect(Number(people.rows[0]?.n)).toBe(1);
  });

  it('keeps tags unique, refuses a wrong "hidden" value, and removes links together with their post or tag', async () => {
    const db = conn.kysely;
    await expect(sql`insert into tags (id, name, label, hidden, created_at) values (${id(41)}, 'housing', 'Housing', 0, ${now})`.execute(db)).rejects.toThrow();
    await expect(sql`insert into tags (id, name, label, hidden, created_at) values (${id(42)}, 'x1', 'x1', 2, ${now})`.execute(db)).rejects.toThrow();
    const housing = await sql<{ id: string }>`select id from tags where name = 'housing'`.execute(db);
    await expect(sql`insert into post_tags (post_id, tag_id, position, created_at) values (${P1}, ${housing.rows[0]!.id}, 1, ${now})`.execute(db)).rejects.toThrow(); // the same tag twice on one post

    await sql`delete from posts where id = ${P1}`.execute(db);
    const left = await sql<{ n: number }>`select count(*) as n from post_tags where post_id = ${P1}`.execute(db);
    expect(Number(left.rows[0]?.n)).toBe(0);
    await sql`delete from tags where id = ${housing.rows[0]!.id}`.execute(db);
    const rest = await sql<{ n: number }>`select count(*) as n from post_tags`.execute(db);
    expect(Number(rest.rows[0]?.n)).toBe(1); // only the health link of P3 is left
  });

  it('can be undone without losing people, posts or jobs, and done again', async () => {
    expect((await migrator.migrateTo('006_mentions')).error).toBeUndefined();
    expect(await exists('tags')).toBe(false);
    expect(await exists('post_tags')).toBe(false);
    expect(await exists('posts', 'search_text')).toBe(false);
    expect(await exists('jobs', 'pay_month')).toBe(false);
    const posts = await sql<{ n: number }>`select count(*) as n from posts`.execute(conn.kysely);
    expect(Number(posts.rows[0]?.n)).toBe(6); // P1 was deleted in the test above
    const jobs = await sql<{ n: number }>`select count(*) as n from jobs`.execute(conn.kysely);
    expect(Number(jobs.rows[0]?.n)).toBe(4);
    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    const tags = await sql<{ name: string }>`select name from tags order by name`.execute(conn.kysely);
    expect(tags.rows.map((r) => r.name)).toEqual(['health', 'housing']); // the old topics are tags again
  });
});
