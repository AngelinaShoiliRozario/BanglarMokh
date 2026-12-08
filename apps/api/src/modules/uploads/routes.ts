import { uploadResultSchema, type UploadResult } from '@banglarmokh/contracts';
import multipart from '@fastify/multipart';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import sharp from 'sharp';
import { z } from 'zod';
import { AppError, badRequest, tooMany, unprocessable } from '../../lib/errors.js';
import { randomHex } from '../../lib/crypto.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { cleanVideo, VideoError } from '../../lib/video.js';
import { limit } from '../../plugins/security.js';
import { detect, type UploadKind } from './sniff.js';

const MB = 1024 * 1024;
/** Biggest file we accept for each kind (before we touch it). */
export const MAX_BYTES: Record<UploadKind, number> = { image: 10 * MB, video: 40 * MB, audio: 5 * MB };
/** Pictures are shrunk to this size. Big enough for a phone screen, small enough to load fast on weak data. */
const IMAGE_MAX_SIDE = 1600;
/** Stops "decompression bombs": a tiny file that unpacks into a gigantic picture. */
const MAX_PIXELS = 40_000_000;
/** One person cannot fill our disk: most uploads in a day. */
const DAILY_UPLOADS = 150;

export const uploadRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, storage } = deps;
  app.addHook('onRequest', app.authenticate);

  await app.register(multipart, {
    throwFileSizeLimit: true,
    limits: { files: 1, fields: 0, parts: 1, fileSize: MAX_BYTES.video, headerPairs: 20 },
  });

  app.post(
    '/',
    {
      config: limit(deps, 30, '10 minutes'),
      schema: { querystring: z.object({ kind: z.enum(['image', 'video', 'audio']) }), response: { 201: uploadResultSchema } },
    },
    async (req, reply) => {
      const me = req.userId;
      const kind: UploadKind = req.query.kind;

      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      if ((await db.uploads.countSince(me, since)) >= DAILY_UPLOADS) throw tooMany('You uploaded a lot today. Please try again tomorrow.');

      if (!req.isMultipart()) throw badRequest('not_multipart', 'Send the file as multipart/form-data');
      const file = await req.file({ limits: { fileSize: MAX_BYTES[kind] } });
      if (!file) throw badRequest('no_file', 'No file was sent');
      const input = await file.toBuffer(); // throws 413 if the file is larger than the limit for this kind

      const found = detect(input, kind);
      if (!found) throw unprocessable('bad_file_type', 'This file type is not allowed');

      let data: Buffer;
      let ext: string;
      let width: number | null = null;
      let height: number | null = null;
      let durationSec: number | null = null;

      if (found.kind === 'image') {
        try {
          // Re-draw the picture ourselves. This removes hidden data (GPS, camera info) and anything dangerous inside the file.
          const { data: out, info } = await sharp(input, { failOn: 'error', limitInputPixels: MAX_PIXELS })
            .rotate() // follow the phone's rotation, then the rotation tag is dropped
            .resize({ width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer({ resolveWithObject: true });
          data = out;
          ext = 'webp';
          width = info.width;
          height = info.height;
        } catch {
          throw unprocessable('bad_image', 'This picture could not be read');
        }
      } else if (found.kind === 'video') {
        try {
          // Measure the video and copy it into a clean file: no GPS place, no phone model, no hidden tracks. Nothing is re-encoded.
          const clean = await cleanVideo(input, found.ext, { ffmpeg: deps.config.ffmpegPath, ffprobe: deps.config.ffprobePath });
          data = clean.data;
          ext = clean.ext;
          width = clean.width;
          height = clean.height;
          durationSec = clean.durationSec;
        } catch (error) {
          if (!(error instanceof VideoError)) throw error;
          req.log.warn({ reason: error.reason }, 'a video was refused');
          // If ffmpeg is missing we refuse the video instead of keeping it with its hidden data (a worker's video can show where they live).
          if (error.reason === 'unavailable') throw new AppError(503, 'video_unavailable', 'Videos cannot be uploaded right now. Please try again later.');
          if (error.reason === 'too_long') throw unprocessable('video_too_long', 'This video is too long');
          throw unprocessable('bad_video', 'This video could not be read');
        }
      } else {
        data = input; // voice messages are stored as they are
        ext = found.ext;
      }

      // A random 128-bit name: nobody can guess a link, and the original file name is never used.
      const name = `${randomHex(16)}.${ext}`;
      const url = await storage.put(name, data);
      await db.uploads.insert({ id: newId(), ownerId: me, kind, url, bytes: data.length, width, height, durationSec, createdAt: nowIso() });

      const result: UploadResult = { url, kind, bytes: data.length, width, height, ...(kind === 'video' ? { durationSec } : {}) };
      return reply.status(201).send(result);
    },
  );
};
