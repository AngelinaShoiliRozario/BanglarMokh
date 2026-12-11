import { loadConfig } from '../config.js';
import { backfillVideos } from '../lib/backfill-videos.js';
import { createDatabase } from './index.js';

/**
 * Staff only, one time after the video update: measure the old videos and remove hidden data (GPS place, phone model) from them.
 *
 *   npm run staff:backfill-videos -- --dry-run         only look and count
 *   npm run staff:backfill-videos                      measure and clean every old video
 *   npm run staff:backfill-videos -- --measure-only    only fill in sizes, keep the files as they are
 *
 * Needs ffmpeg and ffprobe on this machine. Make a backup of the upload folder first: cleaned files replace the old ones.
 */
const flags = new Set(process.argv.slice(2));
const config = loadConfig();
const db = createDatabase(config.databaseUrl);
try {
  await db.migrate();
  const result = await backfillVideos({ db, config }, { dryRun: flags.has('--dry-run'), measureOnly: flags.has('--measure-only'), log: (line) => console.log(line) });
  console.log(`${flags.has('--dry-run') ? 'Dry run: nothing was changed. ' : ''}Checked ${result.checked} old videos: ${result.measured} measured, ${result.cleaned} cleaned, ${result.missing} files missing, ${result.unreadable} could not be read.`);
  if (result.missing + result.unreadable > 0) process.exitCode = 1;
} finally {
  await db.close();
}
