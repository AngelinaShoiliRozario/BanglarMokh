import { copySqliteToPostgres } from './copy.js';

/**
 * npm run db:copy -- --from sqlite:./data/banglarmokh.db --to postgres://user:password@host:5432/banglarmokh
 * Copies everything from SQLite into an EMPTY PostgreSQL database. See docs/DATABASE.md.
 */
function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const from = option('from');
const to = option('to');
if (!from || !to) {
  console.error('Usage: npm run db:copy -- --from sqlite:./data/banglarmokh.db --to postgres://user:password@host:5432/banglarmokh');
  process.exit(2);
}

try {
  const results = await copySqliteToPostgres(from, to, console.log);
  const total = results.reduce((sum, r) => sum + r.rows, 0);
  console.log(`\nDone. ${total} rows in ${results.length} tables were copied and counted on both sides.`);
} catch (error) {
  // Never print the password that is part of the address.
  console.error(`\nCopy failed: ${(error as Error).message.replaceAll(to, '<target>')}`);
  process.exit(1);
}
