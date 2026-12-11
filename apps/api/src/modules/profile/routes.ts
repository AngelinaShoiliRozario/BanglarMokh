import {
  createCvLinkBodySchema,
  createdCvLinkSchema,
  cvDocumentQuerySchema,
  cvDocumentSchema,
  cvLinksResultSchema,
  featuresSchema,
  idParamsSchema,
  okSchema,
  profileLimits,
  trainingBodySchema,
  trainingSchema,
  workCardSchema,
  workEntryBodySchema,
  workEntrySchema,
  type CvLink,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CvLinkRow } from '../../db/index.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { assertCleanText, assertNotImpersonating } from '../marketplace/guards.js';
import { buildCvDocument, canSeeWorkCard, ensureTrustCode, loadWorkCard, newCvToken, toTraining, toWorkEntry } from './service.js';
import { randomToken } from '../../lib/crypto.js';

const DAY_MS = 86_400_000;

export const toCvLink = (r: CvLinkRow, now: Date = new Date()): CvLink => ({
  id: r.id,
  lang: r.lang as CvLink['lang'],
  showPhoto: r.showPhoto === 1,
  showTick: r.showTick === 1,
  showPhone: r.phone !== null,
  createdAt: r.createdAt,
  expiresAt: r.expiresAt,
  opens: r.opens,
  active: r.stoppedAt === null && new Date(r.expiresAt).getTime() > now.getTime(),
});

/** The work card, the CV made from it, and the private CV links. Everything here belongs to the person who is logged in. */
export const profileRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  app.addHook('onRequest', app.authenticate);

  /** Which parts of the app are switched on (the risky ones are OFF until the people and papers around them are ready). */
  app.get('/features', { schema: { response: { 200: featuresSchema } } }, async () => ({ ...deps.config.features }));

  /* ----- work history ----- */

  app.get('/me/work', { schema: { response: { 200: workCardSchema } } }, async (req) => loadWorkCard(db, req.userId));

  app.get('/users/:id/work', { schema: { params: idParamsSchema, response: { 200: workCardSchema } } }, async (req) => {
    const owner = await db.users.byId(req.params.id);
    if (!owner || owner.status !== 'active') throw notFound('Person not found');
    // A person who blocked the viewer looks like "not found", exactly as on the profile.
    if (owner.id !== req.userId && (await db.blocks.between(req.userId, owner.id)) && !(await db.blocks.blockedBy(req.userId, owner.id))) throw notFound('Person not found');
    if (!(await canSeeWorkCard(db, req.userId, owner))) return { history: [], training: [] };
    return loadWorkCard(db, owner.id);
  });

  app.post(
    '/me/work-history',
    { config: limit(deps, 60, '1 hour'), schema: { body: workEntryBodySchema, response: { 201: workEntrySchema } } },
    async (req, reply) => {
      const b = req.body;
      assertCleanText(b.title, b.employer, b.city);
      assertNotImpersonating(b.title);
      if ((await db.profile.work.count(req.userId)) >= profileLimits.workHistory) throw conflict('too_many', 'You can add up to 20 jobs');
      const now = nowIso();
      const row = { id: newId(), userId: req.userId, title: b.title, employer: b.employer, city: b.city, startMonth: b.startMonth, endMonth: b.endMonth, confirmedAt: null, createdAt: now, updatedAt: now };
      await db.profile.work.insert(row);
      reply.code(201);
      return toWorkEntry(row);
    },
  );

  app.put(
    '/me/work-history/:id',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: workEntryBodySchema, response: { 200: workEntrySchema } } },
    async (req) => {
      const b = req.body;
      assertCleanText(b.title, b.employer, b.city);
      assertNotImpersonating(b.title);
      const ok = await db.profile.work.update(req.params.id, req.userId, { title: b.title, employer: b.employer, city: b.city, startMonth: b.startMonth, endMonth: b.endMonth }, nowIso());
      if (!ok) throw notFound('Job not found');
      await db.checks.references.voidForWork(req.params.id); // a reference was about the old text
      const row = (await db.profile.work.list(req.userId)).find((r) => r.id === req.params.id)!;
      return toWorkEntry(row);
    },
  );

  app.delete('/me/work-history/:id', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    if (!(await db.profile.work.remove(req.params.id, req.userId))) throw notFound('Job not found');
    return { ok: true as const };
  });

  /* ----- training and licences ----- */

  app.post(
    '/me/trainings',
    { config: limit(deps, 60, '1 hour'), schema: { body: trainingBodySchema, response: { 201: trainingSchema } } },
    async (req, reply) => {
      const b = req.body;
      assertCleanText(b.title, b.issuer);
      assertNotImpersonating(b.title);
      if ((await db.profile.trainings.count(req.userId)) >= profileLimits.trainings) throw conflict('too_many', 'You can add up to 20 trainings and licences');
      const now = nowIso();
      const row = { id: newId(), userId: req.userId, kind: b.kind, title: b.title, issuer: b.issuer, year: b.year, validUntil: b.validUntil, createdAt: now, updatedAt: now };
      await db.profile.trainings.insert(row);
      reply.code(201);
      return toTraining(row);
    },
  );

  app.put(
    '/me/trainings/:id',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: trainingBodySchema, response: { 200: trainingSchema } } },
    async (req) => {
      const b = req.body;
      assertCleanText(b.title, b.issuer);
      assertNotImpersonating(b.title);
      const ok = await db.profile.trainings.update(req.params.id, req.userId, { kind: b.kind, title: b.title, issuer: b.issuer, year: b.year, validUntil: b.validUntil }, nowIso());
      if (!ok) throw notFound('Training not found');
      return toTraining((await db.profile.trainings.list(req.userId)).find((r) => r.id === req.params.id)!);
    },
  );

  app.delete('/me/trainings/:id', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    if (!(await db.profile.trainings.remove(req.params.id, req.userId))) throw notFound('Training not found');
    return { ok: true as const };
  });

  /* ----- the CV, made from the profile ----- */

  /** The paper for the preview and for printing. The phone is never part of it: the app adds a number only when the person types one. */
  app.get('/me/cv-document', { schema: { querystring: cvDocumentQuerySchema, response: { 200: cvDocumentSchema } } }, async (req) => {
    const me = (await db.users.byId(req.userId))!;
    const q = req.query;
    return buildCvDocument(db, me, { lang: q.lang, showPhoto: q.photo === '1', showTick: q.tick === '1', phone: null }, deps.config.features);
  });

  app.get('/me/cv-links', { schema: { response: { 200: cvLinksResultSchema } } }, async (req) => {
    const rows = await db.profile.cvLinks.listOf(req.userId, 50);
    return { items: rows.map((r) => toCvLink(r)) };
  });

  /** Make a private link. The secret part of the address is returned ONCE; only its hash is saved. */
  app.post(
    '/me/cv-links',
    { config: limit(deps, 20, '1 hour'), schema: { body: createCvLinkBodySchema, response: { 201: createdCvLinkSchema } } },
    async (req, reply) => {
      const b = req.body;
      const now = new Date();
      if (b.phone) assertCleanText(b.phone);
      if ((await db.profile.cvLinks.countActive(req.userId, now.toISOString())) >= profileLimits.activeCvLinks) {
        throw conflict('too_many_links', 'You already share 10 CV links. Stop one first.');
      }
      const { token, hash } = newCvToken();
      const row: CvLinkRow = {
        id: newId(),
        userId: req.userId,
        tokenHash: hash,
        lang: b.lang,
        showPhoto: b.showPhoto ? 1 : 0,
        showTick: b.showTick ? 1 : 0,
        phone: b.phone,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + b.days * DAY_MS).toISOString(),
        opens: 0,
        stoppedAt: null,
      };
      if (b.showTick) await ensureTrustCode(db, req.userId);
      await db.profile.cvLinks.insert(row);
      reply.code(201);
      return { link: toCvLink(row, now), token };
    },
  );

  /** "Stop sharing": the link stops working at once. The row stays so the person still sees how many people opened it. */
  app.post('/me/cv-links/:id/stop', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const own = (await db.profile.cvLinks.listOf(req.userId, 50)).find((l) => l.id === req.params.id);
    if (!own) throw notFound('Link not found');
    await db.profile.cvLinks.stop(own.id, req.userId, nowIso());
    return { ok: true as const };
  });

  /** A new QR code: the QR on CVs that were printed or sent before stops working. */
  app.post('/me/trust-code/reset', { config: limit(deps, 5, '1 hour'), schema: { response: { 200: okSchema } } }, async (req) => {
    await db.profile.trust.replace(req.userId, randomToken(24), nowIso());
    return { ok: true as const };
  });

  void unprocessable;
};
