import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { copySqliteToPostgres, orderTables } from '../src/db/copy.js';
import { connect, migrateToLatest } from '../src/db/sql/connection.js';
import { TEST_DB, isPostgres } from './helpers.js';

describe('orderTables (parents before children)', () => {
  it('puts a table after every table it points to', () => {
    const links = new Map<string, Set<string>>([
      ['replies', new Set(['posts', 'users'])],
      ['posts', new Set(['users', 'groups'])],
      ['users', new Set()],
      ['groups', new Set()],
    ]);
    const order = orderTables(links);
    expect(order.indexOf('users')).toBeLessThan(order.indexOf('posts'));
    expect(order.indexOf('groups')).toBeLessThan(order.indexOf('posts'));
    expect(order.indexOf('posts')).toBeLessThan(order.indexOf('replies'));
  });

  it('ignores tables that are not copied, and a table that points to itself', () => {
    const links = new Map<string, Set<string>>([
      ['a', new Set(['kysely_migration', 'a'])],
      ['b', new Set(['a'])],
    ]);
    expect(orderTables(links)).toEqual(['a', 'b']);
  });

  it('stops when tables point to each other in a circle', () => {
    const links = new Map<string, Set<string>>([
      ['a', new Set(['b'])],
      ['b', new Set(['a'])],
    ]);
    expect(() => orderTables(links)).toThrow(/circle/);
  });
});

describe('sqlite -> postgres copy (runs only with TEST_DATABASE_URL=postgres://...)', () => {
  const run = isPostgres ? describe : describe.skip;
  run('against a real PostgreSQL', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-copy-'));
    const file = join(dir, 'from.db');
    const schema = `bm_copy_${Math.random().toString(16).slice(2, 10)}`;
    const target = `${TEST_DB}${TEST_DB.includes('?') ? '&' : '?'}options=-c%20search_path%3D${schema}`;
    const admin = () => new pg.Client({ connectionString: TEST_DB });

    beforeAll(async () => {
      const a = admin();
      await a.connect();
      await a.query(`create schema ${schema}`);
      await a.end();

      // A small SQLite database with real rows in linked tables.
      const sqlite = connect(`sqlite:${file}`);
      await migrateToLatest(sqlite.kysely, 'sqlite');
      const now = '2026-12-01T10:00:00.000Z';
      const ids = { u1: '01a23052-0000-7000-8000-000000000001', u2: '01a23052-0000-7000-8000-000000000002', p1: '01a23052-0000-7000-8000-0000000000a1' };
      for (const [id, name] of [[ids.u1, 'Rafi Ahmed'], [ids.u2, 'Tanvir Hasan']] as const) {
        await sqlite.kysely.insertInto('users').values({ id, phoneHash: `hash-${id}`, phoneCountry: 'PT', name, nameLower: name.toLowerCase(), nameBn: 'রাফি আহমেদ', bio: "It's \"quoted\"", city: 'lisbon', district: null, area: null, speaks: null, avatarUrl: null, coverUrl: null, uiLang: 'bn', mentionAlerts: 'everyone', trade: 'Cook', skills: '["Cooking"]', languages: '[]', openToWork: 0, openFrom: null, openAudience: 'employers', workVisibility: 'friends', helpedCount: 3, status: 'active', lastSeenAt: null, createdAt: now, updatedAt: now, deletedAt: null }).execute();
      }
      await sqlite.kysely.insertInto('posts').values({ id: ids.p1, authorId: ids.u1, kind: 'post', text: 'Salam from Lisbon', topic: null, searchText: 'salam from lisbon', audience: 'public', groupId: null, city: 'lisbon', likeCount: 2, replyCount: 0, shareCount: 0, viewCount: 9, solvedReplyId: null, solvedAt: null, status: 'visible', createdAt: now, updatedAt: now, deletedAt: null }).execute();
      await sqlite.close();
    });

    afterAll(async () => {
      const a = admin();
      await a.connect();
      await a.query(`drop schema if exists ${schema} cascade`);
      await a.end();
    });

    it('copies every row, keeps the values exactly, and refuses to run a second time', async () => {
      const lines: string[] = [];
      const results = await copySqliteToPostgres(`sqlite:${file}`, target, (l) => lines.push(l));

      const count = (t: string) => results.find((r) => r.table === t)?.rows;
      expect(count('users')).toBe(2);
      expect(count('posts')).toBe(1);
      expect(count('groups')).toBe(8); // the groups every new database starts with
      expect(results.map((r) => r.table)).not.toContain('kysely_migration');
      expect(results.map((r) => r.table)).not.toContain('otp_challenges');
      expect(results.map((r) => r.table).indexOf('users')).toBeLessThan(results.map((r) => r.table).indexOf('posts'));

      const pgDb = connect(target);
      try {
        const user = await pgDb.kysely.selectFrom('users').selectAll().where('id', '=', '01a23052-0000-7000-8000-000000000001').executeTakeFirstOrThrow();
        expect(user).toMatchObject({ name: 'Rafi Ahmed', nameBn: 'রাফি আহমেদ', bio: "It's \"quoted\"", uiLang: 'bn', mentionAlerts: 'everyone', helpedCount: 3, createdAt: '2026-12-01T10:00:00.000Z' });
        const post = await pgDb.kysely.selectFrom('posts').selectAll().executeTakeFirstOrThrow();
        expect(post).toMatchObject({ text: 'Salam from Lisbon', likeCount: 2, viewCount: 9, authorId: user.id });
      } finally {
        await pgDb.close();
      }

      // A second run must not add the same people twice.
      await expect(copySqliteToPostgres(`sqlite:${file}`, target)).rejects.toThrow(/already has people/);
    });
  });
});

describe('copy rules that need no database', () => {
  it('refuses the wrong kinds of address', async () => {
    await expect(copySqliteToPostgres('postgres://a/b', 'postgres://c/d')).rejects.toThrow(/sqlite:/);
    await expect(copySqliteToPostgres('sqlite:./x.db', 'sqlite:./y.db')).rejects.toThrow(/postgres/);
    await expect(copySqliteToPostgres('sqlite::memory:', 'postgres://c/d')).rejects.toThrow(/memory/);
  });
});
