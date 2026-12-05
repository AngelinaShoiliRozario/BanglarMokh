import { cvResultSchema, cvSchema, putCvBodySchema } from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { assertCleanText } from '../marketplace/guards.js';
import { toCv } from '../marketplace/mappers.js';

/** One CV per person. It is private: an employer gets a copy only when the person applies to one of their jobs. */
export const cvRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  app.addHook('onRequest', app.authenticate);

  app.get('/', { schema: { response: { 200: cvResultSchema } } }, async (req) => {
    const cv = await db.cvs.byUser(req.userId);
    return { cv: cv ? toCv(cv) : null };
  });

  app.put('/', { config: limit(deps, 30, '1 hour'), schema: { body: putCvBodySchema, response: { 200: cvSchema } } }, async (req) => {
    const b = req.body;
    // The phone number is checked by its own pattern in the schema. Every other text must not hold ID, card or bank numbers.
    assertCleanText(b.fullName, b.legalStatus, b.city, b.skills);
    await db.cvs.upsert({
      userId: req.userId, fullName: b.fullName, phone: b.phone, legalStatus: b.legalStatus,
      city: b.city, skills: b.skills, updatedAt: nowIso(),
    });
    return toCv((await db.cvs.byUser(req.userId))!);
  });
};
