import { rename, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Database } from '../db/index.js';
import { cleanVideo, probeVideo, VideoError } from './video.js';

export interface BackfillOptions {
  /** Look and report, change nothing. */
  dryRun?: boolean;
  /** Only measure. Do not rewrite the file to remove hidden data. */
  measureOnly?: boolean;
  log?: (line: string) => void;
}
export interface BackfillResult {
  checked: number;
  /** Videos that now have a size and a length. */
  measured: number;
  /** Videos whose file was rewritten without hidden data. */
  cleaned: number;
  /** The file is not on disk any more. */
  missing: number;
  /** The file could not be read as a video. */
  unreadable: number;
}

const PAGE = 50;

/**
 * One-time job for videos that were uploaded before the server measured and cleaned them.
 * It fills in width, height and length (for the 4:5 feed box), and rewrites the file without hidden data such as the GPS place.
 * The file keeps its name and its link, so old posts, shares and chats keep working. It works on files on local disk.
 * Safe to run again: videos that already have a size are skipped. Nothing here prints a person's data, only counts and random file ids.
 */
export async function backfillVideos(
  deps: { db: Database; config: { uploadDir: string; ffmpegPath: string; ffprobePath: string } },
  options: BackfillOptions = {},
): Promise<BackfillResult> {
  const { db, config } = deps;
  const log = options.log ?? (() => undefined);
  const tools = { ffmpeg: config.ffmpegPath, ffprobe: config.ffprobePath };
  const result: BackfillResult = { checked: 0, measured: 0, cleaned: 0, missing: 0, unreadable: 0 };

  let after: string | null = null;
  for (;;) {
    const page = await db.uploads.videosWithoutSize(after, PAGE);
    if (page.length === 0) break;
    for (const row of page) {
      after = row.id;
      result.checked += 1;
      const name = row.url.replace(/^\/uploads\//, '');
      if (!/^[a-f0-9]{32}\.(mp4|webm)$/.test(name)) {
        result.unreadable += 1;
        continue;
      }
      const path = join(config.uploadDir, name);
      const ext = name.endsWith('.webm') ? 'webm' : 'mp4';
      let input: Buffer;
      try {
        input = await readFile(path);
      } catch {
        result.missing += 1;
        log(`missing file for upload ${row.id}`);
        continue;
      }
      try {
        let bytes = input.length;
        let measure: { width: number; height: number; durationSec: number | null };
        if (options.measureOnly || options.dryRun) {
          measure = await probeVideo(path, ext, tools);
        } else {
          const clean = await cleanVideo(input, ext, tools);
          measure = clean;
          bytes = clean.data.length;
          // Write next to the old file, then swap in one step, so a crash never leaves half a video.
          const temp = join(config.uploadDir, `.${name}.new`);
          await writeFile(temp, clean.data, { mode: 0o640, flag: 'w' });
          try {
            await rename(temp, path);
          } catch (error) {
            await rm(temp, { force: true });
            throw error;
          }
          result.cleaned += 1;
        }
        if (!options.dryRun) {
          await db.transaction(async (tx) => {
            await tx.uploads.setMeasured(row.id, { bytes, width: measure.width, height: measure.height, durationSec: measure.durationSec });
            await tx.posts.setVideoSize(row.url, { width: measure.width, height: measure.height, durationSec: measure.durationSec });
          });
        }
        result.measured += 1;
      } catch (error) {
        if (error instanceof VideoError && error.reason === 'unavailable') throw new Error('ffmpeg or ffprobe was not found. Install them or set FFMPEG_PATH and FFPROBE_PATH.');
        result.unreadable += 1;
        log(`could not read upload ${row.id}${error instanceof VideoError ? ` (${error.reason})` : ''}`);
      }
    }
  }
  return result;
}
