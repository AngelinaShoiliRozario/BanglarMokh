import { sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Connection } from '../src/db/sql/connection.js';
import { createMigrationProvider, type SqlDialect } from '../src/db/sql/migrations.js';
import { TEST_DB, isPostgres } from './helpers.js';

/**
 * Migration 009 (private papers, ID and company checks, references, the staff screen) only adds tables and two columns.
 * Every old company stays and gets safe values ("company", not suspended). It can be undone.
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
const [U1, U2, C1, J1, F1, F2, S1, D1, D2, R1, R2, SH1, V1, WH1, REF1, REF2, CK1] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(id);

const TABLES = ['private_files', 'staff_users', 'staff_sessions', 'staff_audit', 'verifications', 'documents', 'document_requests', 'document_shares', 'document_views', 'work_references', 'company_checks', 'job_requirements'];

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

describe('migration 009: private papers, checks, references and staff', () => {
  it('keeps every old company and gives the new columns safe values', async () => {
    expect((await migrator.migrateTo('008_profile_and_cv')).error).toBeUndefined();
    const db = conn.kysely;
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U1}, 'h1', 'PT', ${now}, ${now})`.execute(db);
    await sql`insert into users (id, phone_hash, phone_country, created_at, updated_at) values (${U2}, 'h2', 'BD', ${now}, ${now})`.execute(db);
    await sql`insert into companies (id, owner_id, name, city, created_at, updated_at) values (${C1}, ${U1}, 'Acme Lda', 'Lisbon', ${now}, ${now})`.execute(db);
    expect(await exists('documents')).toBe(false);

    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    for (const t of TABLES) expect(await exists(t)).toBe(true);
    expect(await exists('companies', 'kind')).toBe(true);
    expect(await exists('companies', 'suspended_at')).toBe(true);
    const c = await sql<{ kind: string; suspendedAt: string | null; verifiedAt: string | null }>`select kind, suspended_at, verified_at from companies where id = ${C1}`.execute(db);
    expect(c.rows[0]).toMatchObject({ kind: 'company', suspendedAt: null, verifiedAt: null }); // nobody became verified or an agency by the move
    await expect(sql`update companies set kind = 'bank' where id = ${C1}`.execute(db)).rejects.toThrow();
  });

  it('refuses wrong values and keeps one live row where one is the rule', async () => {
    const db = conn.kysely;
    await sql`insert into jobs (id, company_id, title, city, category, salary, accommodation, created_at, updated_at) values (${J1}, ${C1}, 'Cook', 'Lisbon', 'restaurant', '1000', 'none', ${now}, ${now})`.execute(db);
    await sql`insert into private_files (id, owner_id, purpose, wrapped_key, size, mime, created_at) values (${F1}, ${U2}, 'vault', 'k', 10, 'image/jpeg', ${now})`.execute(db);
    await expect(sql`insert into private_files (id, owner_id, purpose, wrapped_key, size, mime, created_at) values (${F2}, ${U2}, 'public', 'k', 10, 'image/jpeg', ${now})`.execute(db)).rejects.toThrow();

    await sql`insert into staff_users (id, username, password_hash, totp_sealed, role, created_at) values (${S1}, 'checker1', 'h', 's', 'checker', ${now})`.execute(db);
    await expect(sql`insert into staff_users (id, username, password_hash, totp_sealed, role, created_at) values (${id(30)}, 'checker1', 'h', 's', 'checker', ${now})`.execute(db)).rejects.toThrow(); // one name, one account
    await expect(sql`insert into staff_users (id, username, password_hash, totp_sealed, role, created_at) values (${id(31)}, 'boss', 'h', 's', 'owner', ${now})`.execute(db)).rejects.toThrow();

    // verification: one row for each person and level, and only known values
    await sql`insert into verifications (id, user_id, level, status, submitted_at, created_at, updated_at) values (${id(40)}, ${U2}, 'id', 'pending', ${now}, ${now}, ${now})`.execute(db);
    await expect(sql`insert into verifications (id, user_id, level, status, submitted_at, created_at, updated_at) values (${id(41)}, ${U2}, 'id', 'pending', ${now}, ${now}, ${now})`.execute(db)).rejects.toThrow();
    await expect(sql`insert into verifications (id, user_id, level, status, submitted_at, created_at, updated_at) values (${id(42)}, ${U2}, 'gold', 'pending', ${now}, ${now}, ${now})`.execute(db)).rejects.toThrow();
    await expect(sql`insert into verifications (id, user_id, level, status, submitted_at, created_at, updated_at) values (${id(43)}, ${U2}, 'work_ready', 'bought', ${now}, ${now}, ${now})`.execute(db)).rejects.toThrow(); // trust is never "bought"

    // documents: one passport, but many training papers
    await sql`insert into documents (id, user_id, kind, created_at, updated_at) values (${D1}, ${U2}, 'passport', ${now}, ${now})`.execute(db);
    await expect(sql`insert into documents (id, user_id, kind, created_at, updated_at) values (${D2}, ${U2}, 'passport', ${now}, ${now})`.execute(db)).rejects.toThrow();
    await sql`insert into documents (id, user_id, kind, created_at, updated_at) values (${id(50)}, ${U2}, 'training', ${now}, ${now})`.execute(db);
    await sql`insert into documents (id, user_id, kind, created_at, updated_at) values (${id(51)}, ${U2}, 'training', ${now}, ${now})`.execute(db);
    await expect(sql`insert into documents (id, user_id, kind, created_at, updated_at) values (${id(52)}, ${U2}, 'criminal_record', ${now}, ${now})`.execute(db)).rejects.toThrow(); // not collected at all
    await expect(sql`insert into documents (id, user_id, kind, status, created_at, updated_at) values (${id(53)}, ${U2}, 'nif', 'verified', ${now}, ${now})`.execute(db)).rejects.toThrow();

    // requests: no two open requests for the same job and person, but a new one after the first was answered
    await sql`insert into document_requests (id, company_id, job_id, worker_id, kinds, created_at) values (${R1}, ${C1}, ${J1}, ${U2}, '["passport"]', ${now})`.execute(db);
    await expect(sql`insert into document_requests (id, company_id, job_id, worker_id, kinds, created_at) values (${R2}, ${C1}, ${J1}, ${U2}, '["nif"]', ${now})`.execute(db)).rejects.toThrow();
    await sql`update document_requests set status = 'allowed', answered_at = ${later} where id = ${R1}`.execute(db);
    await sql`insert into document_requests (id, company_id, job_id, worker_id, kinds, created_at) values (${R2}, ${C1}, ${J1}, ${U2}, '["nif"]', ${later})`.execute(db);
    await expect(sql`update document_requests set status = 'maybe' where id = ${R2}`.execute(db)).rejects.toThrow();

    // shares: one row for each paper of a request; a look is tied to a share and has a unique secret
    await sql`insert into document_shares (id, request_id, document_id, expires_at, created_at) values (${SH1}, ${R1}, ${D1}, ${later}, ${now})`.execute(db);
    await expect(sql`insert into document_shares (id, request_id, document_id, expires_at, created_at) values (${id(60)}, ${R1}, ${D1}, ${later}, ${now})`.execute(db)).rejects.toThrow();
    await sql`insert into document_views (id, share_id, viewer_id, token_hash, expires_at, created_at) values (${V1}, ${SH1}, ${U1}, 'tok-one', ${later}, ${now})`.execute(db);
    await expect(sql`insert into document_views (id, share_id, viewer_id, token_hash, expires_at, created_at) values (${id(61)}, ${SH1}, ${U1}, 'tok-one', ${later}, ${now})`.execute(db)).rejects.toThrow();
    const share = await sql<{ showNumber: number; stoppedAt: string | null }>`select show_number, stopped_at from document_shares where id = ${SH1}`.execute(db);
    expect(Number(share.rows[0]?.showNumber)).toBe(0); // the number stays hidden unless the person says "show the number"
    expect(share.rows[0]?.stoppedAt).toBeNull();

    // references: one live reference for each job of a person; a new one is allowed after the first was declined
    await sql`insert into work_history (id, user_id, title, employer, start_month, created_at, updated_at) values (${WH1}, ${U2}, 'Cook', 'Cafe Sol', '2024-03', ${now}, ${now})`.execute(db);
    await sql`insert into work_references (id, user_id, work_id, referee_name, referee_hash, token_hash, status, created_at, expires_at) values (${REF1}, ${U2}, ${WH1}, 'Ana', 'rh1', 'rt1', 'sent', ${now}, ${later})`.execute(db);
    await expect(sql`insert into work_references (id, user_id, work_id, referee_name, referee_hash, token_hash, status, created_at, expires_at) values (${REF2}, ${U2}, ${WH1}, 'Bo', 'rh2', 'rt2', 'sent', ${now}, ${later})`.execute(db)).rejects.toThrow();
    await sql`update work_references set status = 'declined' where id = ${REF1}`.execute(db);
    await sql`insert into work_references (id, user_id, work_id, referee_name, referee_hash, token_hash, status, created_at, expires_at) values (${REF2}, ${U2}, ${WH1}, 'Bo', 'rh2', 'rt2', 'sent', ${now}, ${later})`.execute(db);
    await expect(sql`update work_references set relation = 'cousin' where id = ${REF2}`.execute(db)).rejects.toThrow(); // family is not a reference

    // company checks: one row for each kind, only known kinds and states; job papers: only the two Portuguese levels
    await sql`insert into company_checks (id, company_id, kind, status, submitted_at, created_at, updated_at) values (${CK1}, ${C1}, 'nipc', 'pending', ${now}, ${now}, ${now})`.execute(db);
    await expect(sql`insert into company_checks (id, company_id, kind, status, submitted_at, created_at, updated_at) values (${id(70)}, ${C1}, 'nipc', 'pending', ${now}, ${now}, ${now})`.execute(db)).rejects.toThrow();
    await expect(sql`insert into company_checks (id, company_id, kind, status, submitted_at, created_at, updated_at) values (${id(71)}, ${C1}, 'bribe', 'pending', ${now}, ${now}, ${now})`.execute(db)).rejects.toThrow();
    await sql`insert into job_requirements (job_id, docs, portuguese, updated_at) values (${J1}, '["nif"]', 'basic', ${now})`.execute(db);
    await expect(sql`update job_requirements set portuguese = 'native' where job_id = ${J1}`.execute(db)).rejects.toThrow();
  });

  it('removes a document together with its shares and looks, and a person together with everything of theirs', async () => {
    const db = conn.kysely;
    await sql`delete from documents where id = ${D1}`.execute(db);
    expect(await count('document_shares', sql`id = ${SH1}`)).toBe(0);
    expect(await count('document_views', sql`id = ${V1}`)).toBe(0);

    await sql`delete from users where id = ${U2}`.execute(db);
    for (const t of ['private_files', 'verifications', 'documents', 'document_requests', 'work_references']) {
      expect(await count(t, sql`${sql.ref(t === 'document_requests' ? 'worker_id' : t === 'private_files' ? 'owner_id' : 'user_id')} = ${U2}`)).toBe(0);
    }
    // the company, its job and its checks stay: they belong to another person
    expect(await count('companies', sql`id = ${C1}`)).toBe(1);
    expect(await count('company_checks', sql`company_id = ${C1}`)).toBe(1);
    await sql`delete from companies where id = ${C1}`.execute(db);
    expect(await count('company_checks', sql`company_id = ${C1}`)).toBe(0);
    expect(await count('job_requirements', sql`job_id = ${J1}`)).toBe(0);
  });

  it('can be undone without losing people or companies, and done again', async () => {
    const db = conn.kysely;
    await sql`insert into companies (id, owner_id, name, city, created_at, updated_at) values (${C1}, ${U1}, 'Acme Lda', 'Lisbon', ${now}, ${now})`.execute(db);
    expect((await migrator.migrateTo('008_profile_and_cv')).error).toBeUndefined();
    for (const t of TABLES) expect(await exists(t)).toBe(false);
    expect(await exists('companies', 'kind')).toBe(false);
    expect(await exists('companies', 'suspended_at')).toBe(false);
    expect(await count('companies', sql`id = ${C1}`)).toBe(1);
    expect(await count('users', sql`id = ${U1}`)).toBe(1);
    expect((await migrator.migrateToLatest()).error).toBeUndefined();
    for (const t of TABLES) expect(await exists(t)).toBe(true);
    expect(await count('companies', sql`id = ${C1} and kind = 'company'`)).toBe(1);
  });
});
