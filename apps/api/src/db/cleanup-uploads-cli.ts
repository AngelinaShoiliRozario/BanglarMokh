import { resolve } from 'node:path';
import { loadConfig } from '../config.js';
import { cleanupUploads } from '../lib/cleanup-uploads.js';
import { LocalDiskStorage } from '../providers/storage.js';
import { createDatabase } from './index.js';

/**
 * Staff only: remove photos and videos that were uploaded but never used.
 *
 *   npm run staff:cleanup-uploads -- --dry-run        only look and count
 *   npm run staff:cleanup-uploads                     remove files older than UPLOAD_CLEANUP_HOURS (24 hours unless you changed it)
 *   npm run staff:cleanup-uploads -- --hours=72       use another age, for this run only
 *
 * The server also does this by itself every hour. A file that is used anywhere (post, story, profile, chat) is never removed.
 */
const args = process.argv.slice(2);
const hoursArg = args.find((a) => a.startsWith('--hours='));
const hours = hoursArg ? Number(hoursArg.slice('--hours='.length)) : undefined;
if (hours !== undefined && (!Number.isFinite(hours) || hours < 1 || hours > 720)) {
  console.error('--hours must be a number from 1 to 720');
  process.exit(1);
}

const config = loadConfig();
const db = createDatabase(config.databaseUrl);
try {
  await db.migrate();
  const result = await cleanupUploads(
    { db, storage: new LocalDiskStorage(resolve(config.uploadDir)), config },
    { dryRun: args.includes('--dry-run'), hours, log: (line) => console.log(line) },
  );
  if (result.failed > 0) process.exitCode = 1;
} finally {
  await db.close();
}
