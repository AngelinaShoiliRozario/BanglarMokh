import BetterSqlite3 from 'better-sqlite3';
import pg from 'pg';
import { connect, migrateToLatest, parseDatabaseUrl } from './sql/connection.js';

/**
 * One-time copy of ALL data from a SQLite file to an empty PostgreSQL database (for the day you switch).
 *
 * Safe by design:
 *  - the SQLite file is opened read-only, so it is never changed;
 *  - it refuses to write into a PostgreSQL database that already has people in it;
 *  - everything is written in ONE transaction: if anything fails, nothing is kept;
 *  - before it commits, it counts the rows of every table on both sides and stops if a number differs.
 *
 * Not copied: the bookkeeping tables of the migrator (PostgreSQL makes its own) and the login codes
 * (they live a few minutes only, so nobody needs them after the switch).
 */
const SKIP = new Set(['kysely_migration', 'kysely_migration_lock', 'otp_challenges']);

export interface CopyResult {
  table: string;
  rows: number;
}

const quote = (name: string): string => `"${name.replace(/"/g, '""')}"`;

/** Parents first, children after: a table is copied only when every table it points to is already there. */
export function orderTables(links: Map<string, Set<string>>): string[] {
  const done = new Set<string>();
  const order: string[] = [];
  const names = [...links.keys()].sort();
  while (order.length < names.length) {
    const next = names.find((n) => !done.has(n) && [...(links.get(n) ?? [])].every((p) => p === n || done.has(p) || !links.has(p)));
    if (!next) throw new Error('The tables point to each other in a circle. Copy them by hand.');
    done.add(next);
    order.push(next);
  }
  return order;
}

export async function copySqliteToPostgres(from: string, to: string, log: (line: string) => void = () => {}): Promise<CopyResult[]> {
  const source = parseDatabaseUrl(from);
  const target = parseDatabaseUrl(to);
  if (source.dialect !== 'sqlite' || target.dialect !== 'postgres') throw new Error('The source must start with sqlite: and the target with postgres://');
  if (source.file === ':memory:') throw new Error('A database in memory cannot be copied. Use a file.');

  // 1. Make sure the PostgreSQL database has all our tables (a no-op when it is already up to date).
  const connection = connect(to);
  try {
    const applied = await migrateToLatest(connection.kysely, 'postgres');
    if (applied.length) log(`PostgreSQL tables created: ${applied.join(', ')}`);
  } finally {
    await connection.close();
  }

  const sqlite = new BetterSqlite3(source.file, { readonly: true, fileMustExist: true });
  const client = new pg.Client({ connectionString: target.url });
  await client.connect();
  try {
    const names = (sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as Array<{ name: string }>)
      .map((r) => r.name)
      .filter((n) => !SKIP.has(n));
    const links = new Map<string, Set<string>>();
    for (const name of names) {
      const fks = sqlite.prepare(`pragma foreign_key_list(${quote(name)})`).all() as Array<{ table: string }>;
      links.set(name, new Set(fks.map((f) => f.table)));
    }
    const order = orderTables(links);

    const people = await client.query<{ n: number }>('select count(*)::int as n from users');
    if ((people.rows[0]?.n ?? 0) > 0) throw new Error('The PostgreSQL database already has people in it. Use a new, empty database.');

    const results: CopyResult[] = [];
    await client.query('BEGIN');
    // A new database already holds the starter groups that the migrations add. The SQLite file has its own copy of
    // them (same names, other ids), so they are removed first. This is safe: nobody has an account here yet.
    for (const table of [...order].reverse()) await client.query(`delete from ${quote(table)}`);
    for (const table of order) {
      const columns = (sqlite.prepare(`pragma table_info(${quote(table)})`).all() as Array<{ name: string }>).map((c) => c.name);
      const list = columns.map(quote).join(', ');
      // PostgreSQL allows 65,535 values in one statement.
      const per = Math.max(1, Math.min(500, Math.floor(60_000 / columns.length)));
      let batch: unknown[][] = [];
      let rows = 0;

      const flush = async (): Promise<void> => {
        if (batch.length === 0) return;
        const marks = batch.map((_, r) => `(${columns.map((_c, c) => `$${r * columns.length + c + 1}`).join(', ')})`).join(', ');
        await client.query(`insert into ${quote(table)} (${list}) values ${marks}`, batch.flat());
        rows += batch.length;
        batch = [];
      };

      for (const row of sqlite.prepare(`select ${list} from ${quote(table)}`).raw().iterate() as Iterable<unknown[]>) {
        batch.push(row);
        if (batch.length >= per) await flush();
      }
      await flush();

      const before = (sqlite.prepare(`select count(*) as n from ${quote(table)}`).get() as { n: number }).n;
      const after = (await client.query<{ n: number }>(`select count(*)::int as n from ${quote(table)}`)).rows[0]?.n ?? -1;
      if (before !== after || before !== rows) throw new Error(`Table ${table}: ${before} rows in SQLite but ${after} in PostgreSQL. Nothing was saved.`);
      log(`${table.padEnd(24)} ${String(rows).padStart(6)} rows`);
      results.push({ table, rows });
    }
    await client.query('COMMIT');
    return results;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
    sqlite.close();
  }
}
