import {
  applicantSchema,
  applyResultSchema,
  companyOverviewSchema,
  conversationSchema,
  createCompanyBodySchema,
  idParamsSchema,
  myCompanyResultSchema,
  myCompanySchema,
  pageOf,
  pageQuerySchema,
  updateApplicantBodySchema,
  updateCompanyBodySchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CompanyPatch } from '../../db/sql/repos/companies.js';
import { conflict, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { toPage } from '../../lib/pagination.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { createChatsService } from '../chats/service.js';
import { assertCleanText, assertNotImpersonating, requireCompany } from '../marketplace/guards.js';
import { toApplicant, toJob, toMyCompany } from '../marketplace/mappers.js';
import { notify } from '../notifications/service.js';
import { refreshCompany } from '../trust/company-state.js';

/** The employer side: my company, its numbers, and the people who applied. */
export const companyRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const chats = createChatsService(deps);
  app.addHook('onRequest', app.authenticate);

  /** A person with no company yet gets { company: null }, so the app can show the "create company" form. */
  app.get('/mine', { schema: { response: { 200: myCompanyResultSchema } } }, async (req) => {
    const c = await db.companies.byOwner(req.userId);
    return { company: c ? toMyCompany(c) : null };
  });

  app.post(
    '/',
    { config: limit(deps, 5, '1 hour'), schema: { body: createCompanyBodySchema, response: { 201: myCompanySchema } } },
    async (req, reply) => {
      const b = req.body;
      assertNotImpersonating(b.name);
      assertCleanText(b.name, b.about); // the tax number is private and is checked by its own rule
      if (await db.companies.byOwner(req.userId)) throw conflict('company_exists', 'You already have a company');
      const now = nowIso();
      try {
        await db.companies.insert({
          id: newId(), ownerId: req.userId, name: b.name, nipc: b.nipc ?? null, city: b.city, about: b.about,
          verifiedAt: null, kind: 'company', createdAt: now, updatedAt: now,
        });
      } catch (e) {
        // Two quick taps: the database allows one company per person, so the second insert fails.
        if (await db.companies.byOwner(req.userId)) throw conflict('company_exists', 'You already have a company');
        throw e;
      }
      reply.code(201);
      return toMyCompany((await db.companies.byOwner(req.userId))!);
    },
  );

  app.patch(
    '/mine',
    { config: limit(deps, 20, '1 hour'), schema: { body: updateCompanyBodySchema, response: { 200: myCompanySchema } } },
    async (req) => {
      const c = await requireCompany(db, req.userId);
      const b = req.body;
      if (b.name !== undefined) assertNotImpersonating(b.name);
      assertCleanText(b.name, b.about);

      const patch: CompanyPatch = {};
      if (b.name !== undefined) patch.name = b.name;
      if (b.city !== undefined) patch.city = b.city;
      if (b.about !== undefined) patch.about = b.about;
      if (b.nipc !== undefined) patch.nipc = b.nipc;
      // A staff check was made for THIS name and tax number. If either changes, the badge must be earned again.
      const identityChanged = (b.name !== undefined && b.name !== c.name) || (b.nipc !== undefined && b.nipc !== c.nipc);
      if (identityChanged && c.verifiedAt) patch.verifiedAt = null;

      const now = nowIso();
      await db.transaction(async (tx) => {
        await tx.companies.update(c.id, patch, now);
        if (!identityChanged) return;
        if (deps.config.features.companyChecks) {
          // The checks of the tax number and of the registry were made for the old name and number.
          await tx.checks.companyChecks.invalidate(c.id, ['nipc', 'registry'], 'The name or the tax number was changed', now);
          await refreshCompany(tx, c.id, now);
        } else if (c.verifiedAt) {
          await tx.papers.shares.stopForCompany(c.id, now); // the mark is gone, so the papers that were shared with it are closed
        }
      });
      return toMyCompany((await db.companies.byOwner(req.userId))!);
    },
  );

  /** The numbers on top of the employer panel, and my jobs. */
  app.get('/mine/overview', { schema: { response: { 200: companyOverviewSchema } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    const [activeJobs, applicants, views, jobs] = await Promise.all([
      db.jobs.countActive(c.id),
      db.jobs.countApplicants(c.id),
      db.jobs.countViews(c.id),
      db.jobs.listForCompany(c.id, req.userId, 50),
    ]);
    return { company: toMyCompany(c), activeJobs, applicants, views, jobs: jobs.map((j) => toJob(j, req.userId)) };
  });

  app.get('/mine/applicants', { schema: { querystring: pageQuerySchema, response: { 200: pageOf(applicantSchema) } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    const rows = await db.jobs.applications.listForCompany(c.id, { cursor: req.query.cursor, limit: req.query.limit });
    const page = toPage(rows, req.query.limit);
    return { items: page.items.map(toApplicant), nextCursor: page.nextCursor };
  });

  /** New, shortlisted, interview, hired or not selected. The applicant gets a notice in the company's name. */
  app.patch(
    '/mine/applicants/:id',
    { config: limit(deps, 120, '1 hour'), schema: { params: idParamsSchema, body: updateApplicantBodySchema, response: { 200: applyResultSchema } } },
    async (req) => {
      const c = await requireCompany(db, req.userId);
      const a = await db.jobs.applications.byId(req.params.id);
      // Applicants of other companies look exactly like "not found".
      if (!a || a.companyId !== c.id) throw notFound('Applicant not found');
      const status = req.body.status;
      if (a.status !== status) {
        await db.transaction(async (tx) => {
          await tx.jobs.applications.setStatus(a.id, status, nowIso());
          if (status !== 'new') {
            await notify(tx.notifications, {
              userId: a.applicantId, type: 'application_status', actorId: null, // sent in the company's name, not the owner's
              target: { type: 'job', id: a.jobId }, data: { title: a.jobTitle, company: c.name, status },
            });
          }
        });
      }
      return { status };
    },
  );

  /** The employer answers a person who applied. Only people who applied can be contacted, so employers cannot cold-message. */
  app.post(
    '/mine/applicants/:id/contact',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: conversationSchema } } },
    async (req) => {
      const c = await requireCompany(db, req.userId);
      const a = await db.jobs.applications.byId(req.params.id);
      if (!a || a.companyId !== c.id) throw notFound('Applicant not found');
      return chats.openMarketplace(req.userId, a.applicantId);
    },
  );
};
