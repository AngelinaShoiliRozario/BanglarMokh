import { loadConfig } from '../config.js';
import { createDatabase } from './index.js';

/** npm run db:migrate  : create or update all tables for the DATABASE_URL in .env */
const config = loadConfig();
const db = createDatabase(config.databaseUrl);
const done = await db.migrate();
console.log(done.length ? `Applied: ${done.join(', ')}` : 'Database is already up to date.');
await db.close();
