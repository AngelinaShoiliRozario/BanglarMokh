import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { CamelCasePlugin, Kysely, PostgresDialect, SqliteDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import pg from 'pg';
import { createMigrationProvider, type SqlDialect } from './migrations.js';
import type { DB } from './schema.js';

export interface Connection {
  kysely: Kysely<DB>;
  dialect: SqlDialect;
  close(): Promise<void>;
}

export type ParsedUrl = { dialect: 'sqlite'; file: string } | { dialect: 'postgres'; url: string };

/**
 * THE ONLY PLACE that knows which database is used.
 *   sqlite:./data/app.db        a file (development, small servers)
 *   sqlite::memory:             in memory (tests)
 *   postgres://user:pass@host/db   PostgreSQL (later)
 */
export function parseDatabaseUrl(url: string): ParsedUrl {
  if (url.startsWith('sqlite:')) {
    const rest = url.slice('sqlite:'.length);
    return { dialect: 'sqlite', file: rest === ':memory:' ? ':memory:' : rest };
  }
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) return { dialect: 'postgres', url };
  throw new Error('DATABASE_URL must start with sqlite: or postgres://');
}

export function connect(databaseUrl: string): Connection {
  const parsed = parseDatabaseUrl(databaseUrl);

  if (parsed.dialect === 'sqlite') {
    if (parsed.file !== ':memory:') mkdirSync(dirname(resolve(parsed.file)), { recursive: true });
    const sqlite = new BetterSqlite3(parsed.file);
    sqlite.pragma('journal_mode = WAL'); // readers do not block the writer
    sqlite.pragma('foreign_keys = ON'); // SQLite ignores foreign keys unless you ask
    sqlite.pragma('busy_timeout = 5000');
    sqlite.pragma('synchronous = NORMAL');
    const kysely = new Kysely<DB>({ dialect: new SqliteDialect({ database: sqlite }), plugins: [new CamelCasePlugin()] });
    return { kysely, dialect: 'sqlite', close: () => kysely.destroy() };
  }

  // PostgreSQL: make it return the same JS values as SQLite (ISO strings and plain numbers).
  const types = {
    getTypeParser: (oid: number, format?: 'text' | 'binary') => {
      if (oid === 20) return (v: string) => Number(v); // bigint, for count(*)
      if (oid === 1184 || oid === 1114) return (v: string) => new Date(v).toISOString(); // timestamptz / timestamp
      return pg.types.getTypeParser(oid, format as 'text');
    },
  };
  const pool = new pg.Pool({ connectionString: parsed.url, max: 10, types: types as never });
  const kysely = new Kysely<DB>({ dialect: new PostgresDialect({ pool }), plugins: [new CamelCasePlugin()] });
  return { kysely, dialect: 'postgres', close: () => kysely.destroy() };
}

export async function migrateToLatest(kysely: Kysely<DB>, dialect: SqlDialect): Promise<string[]> {
  // PostgreSQL: keep the migration bookkeeping tables in the SAME schema as our tables.
  // (Without this, Kysely may see a "kysely_migration" table of another schema and skip creating its own.)
  let migrationTableSchema: string | undefined;
  if (dialect === 'postgres') {
    const res = await sql<{ schema: string }>`SELECT current_schema() AS schema`.execute(kysely);
    migrationTableSchema = res.rows[0]?.schema;
  }
  const migrator = new Migrator({ db: kysely, provider: createMigrationProvider(dialect), ...(migrationTableSchema ? { migrationTableSchema } : {}) });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error;
  return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}
