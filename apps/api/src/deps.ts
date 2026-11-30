import { resolve } from 'node:path';
import type { Config } from './config.js';
import { createDatabase } from './db/index.js';
import { ConsoleSms } from './providers/sms.js';
import { LocalDiskStorage } from './providers/storage.js';
import type { Deps } from './types.js';

/**
 * The one place that decides which real services the app uses.
 * Later changes happen here, in one line each:
 *   - SMS company  -> replace ConsoleSms
 *   - S3 / R2 files -> replace LocalDiskStorage
 *   - PostgreSQL   -> nothing to change here, just set DATABASE_URL
 */
export function buildDeps(config: Config): Deps {
  return {
    config,
    db: createDatabase(config.databaseUrl),
    sms: new ConsoleSms(config.isProd),
    storage: new LocalDiskStorage(resolve(config.uploadDir)),
  };
}
