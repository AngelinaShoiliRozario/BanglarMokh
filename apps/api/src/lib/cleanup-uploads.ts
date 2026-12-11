import type { Database } from '../db/index.js';
import type { StorageProvider } from '../providers/storage.js';

export interface CleanupOptions {
  /** Only count what would be removed. Nothing is changed. */
  dryRun?: boolean;
  /** Overrides the age from the settings (hours). */
  hours?: number;
  /** For tests: the clock. */
  now?: Date;
  /** The most files one run removes (so a first run on a big folder cannot hold the server for long). */
  maxFiles?: number;
  log?: (line: string) => void;
}
export interface CleanupResult {
  /** Files that nobody used and are old enough. */
  found: number;
  removed: number;
  /** The record is gone but the file could not be deleted from disk (it stays; staff can remove it). */
  failed: number;
}

const PAGE = 200;

/**
 * Removes photos and videos that were uploaded but never used (not in a post, a story, a profile, a chat), after UPLOAD_CLEANUP_HOURS.
 * The new post box uploads a photo the moment it is chosen, so a post that is never sent leaves its photos behind: this cleans them up.
 * A file is kept as long as ANY place points to it (see FILE_REFERENCES). The record is removed first, with the check repeated inside
 * the same statement, then the file is deleted: a file that was attached a moment ago is never removed.
 * Nothing here logs a person's data, only counts.
 */
export async function cleanupUploads(
  deps: { db: Database; storage: StorageProvider; config: { uploadCleanupHours: number } },
  options: CleanupOptions = {},
): Promise<CleanupResult> {
  const hours = options.hours ?? deps.config.uploadCleanupHours;
  const result: CleanupResult = { found: 0, removed: 0, failed: 0 };
  if (hours <= 0) return result; // switched off
  const cutoff = new Date((options.now ?? new Date()).getTime() - hours * 3600_000).toISOString();
  const maxFiles = options.maxFiles ?? 2000;

  let after: string | null = null;
  while (result.found < maxFiles) {
    const page = await deps.db.uploads.unusedBefore(cutoff, after, Math.min(PAGE, maxFiles - result.found));
    if (page.length === 0) break;
    for (const row of page) {
      after = row.id;
      result.found += 1;
      if (options.dryRun) continue;
      if (!(await deps.db.uploads.removeIfUnused(row.id))) continue; // somebody attached it just now: keep it
      try {
        await deps.storage.remove(row.url);
        result.removed += 1;
      } catch {
        result.failed += 1;
      }
    }
  }
  options.log?.(`${options.dryRun ? 'Dry run: nothing was changed. ' : ''}Unused files: ${result.found} found, ${result.removed} removed, ${result.failed} could not be deleted from disk.`);
  return result;
}
