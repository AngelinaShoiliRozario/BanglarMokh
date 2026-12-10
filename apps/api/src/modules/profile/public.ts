import { cvDocumentSchema, cvTokenParamsSchema, trustCodeParamsSchema, trustPageSchema } from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { notFound } from '../../lib/errors.js';
import { limit } from '../../plugins/security.js';
import { buildCvDocument, hashCvToken, optionsOfLink, trustTicks } from './service.js';

/**
 * The only routes that work WITHOUT a login. Each one needs a long secret that cannot be guessed (192 random bits).
 *  - a private CV link: the paper the person chose to share, for a few days
 *  - a trust code (the QR on the CV): only the name and the ticks with their dates, never a paper or a number
 * A wrong, stopped or old secret always gives the same answer, so nobody can learn anything from the error.
 * The address of the person who opens a link is NOT saved.
 */
export const publicRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
  });

  app.get(
    '/cv/:token',
    { config: limit(deps, 60, '1 minute'), schema: { params: cvTokenParamsSchema, response: { 200: cvDocumentSchema } } },
    async (req) => {
      const link = await db.profile.cvLinks.byTokenHash(hashCvToken(req.params.token));
      if (!link || link.stoppedAt !== null || new Date(link.expiresAt).getTime() <= Date.now()) throw notFound('This link does not work any more');
      const owner = await db.users.byId(link.userId);
      if (!owner || owner.status !== 'active') throw notFound('This link does not work any more');
      await db.profile.cvLinks.addOpen(link.id);
      return buildCvDocument(db, owner, optionsOfLink(link), deps.config.features);
    },
  );

  app.get(
    '/trust/:code',
    { config: limit(deps, 60, '1 minute'), schema: { params: trustCodeParamsSchema, response: { 200: trustPageSchema } } },
    async (req) => {
      const userId = await db.profile.trust.userOfCode(req.params.code);
      const owner = userId ? await db.users.byId(userId) : undefined;
      if (!owner || owner.status !== 'active') throw notFound('This page does not exist');
      return { name: owner.name, ticks: await trustTicks(db, owner, deps.config.features) };
    },
  );
};
