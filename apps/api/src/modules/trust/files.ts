import { privateFileResultSchema, trustLimits } from '@banglarmokh/contracts';
import multipart from '@fastify/multipart';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import sharp from 'sharp';
import { z } from 'zod';
import { badRequest, tooMany, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { detect } from '../uploads/sniff.js';

const MB = 1024 * 1024;
/** Photos of papers: big enough to read a small print, small enough for weak data. */
const MAX_BYTES = 10 * MB;
const MAX_SIDE = 2000;
const MAX_PIXELS = 40_000_000;

/**
 * A photo of a paper goes here, never to /v1/uploads. The photo is re-drawn (this removes hidden data such as the GPS place),
 * locked, and saved in the private folder. The answer holds only an id: nobody can read the photo back by that id.
 */
export const privateFileRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, vault } = deps;
  app.addHook('onRequest', app.authenticate);

  await app.register(multipart, { throwFileSizeLimit: true, limits: { files: 1, fields: 0, parts: 1, fileSize: MAX_BYTES, headerPairs: 20 } });

  app.post(
    '/',
    {
      config: limit(deps, 20, '10 minutes'),
      schema: { querystring: z.object({ purpose: z.enum(['vault', 'check']) }), response: { 201: privateFileResultSchema } },
    },
    async (req, reply) => {
      const me = req.userId;
      const now = nowIso();
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      if ((await db.privateFiles.countSince(me, since)) >= trustLimits.privateUploadsPerDay) throw tooMany('You added a lot of photos today. Please try again tomorrow.');

      if (!req.isMultipart()) throw badRequest('not_multipart', 'Send the photo as multipart/form-data');
      const file = await req.file({ limits: { fileSize: MAX_BYTES } });
      if (!file) throw badRequest('no_file', 'No photo was sent');
      const input = await file.toBuffer(); // 413 when it is larger than the limit

      if (!detect(input, 'image')) throw unprocessable('bad_file_type', 'Please send a photo (JPG, PNG or WebP)');
      let data: Buffer;
      try {
        data = await sharp(input, { failOn: 'error', limitInputPixels: MAX_PIXELS })
          .rotate()
          .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: 85 })
          .toBuffer();
      } catch {
        throw unprocessable('bad_image', 'This photo could not be read');
      }

      const id = newId();
      const { wrappedKey, keyVersion } = await vault.put(id, data);
      try {
        await db.privateFiles.insert({
          id, ownerId: me, purpose: req.query.purpose, wrappedKey, keyVersion, size: data.length, mime: 'image/jpeg', createdAt: now, claimedAt: null, deleteAfter: null,
        });
      } catch (error) {
        await vault.remove(id).catch(() => undefined);
        throw error;
      }
      return reply.status(201).send({ id });
    },
  );
};
