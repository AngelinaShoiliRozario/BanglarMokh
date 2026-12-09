import {
  answerQuestionBodySchema,
  applyBodySchema,
  applyResultSchema,
  askQuestionBodySchema,
  conversationSchema,
  createJobBodySchema,
  idParamsSchema,
  jobQuestionSchema,
  jobSchema,
  jobsQuerySchema,
  marketplaceLimits,
  okSchema,
  pageOf,
  questionParamsSchema,
  updateJobBodySchema,
  type CvSnapshot,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { JobRow } from '../../db/index.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { parseMonthlyPay } from '../../lib/pay.js';
import { toPage } from '../../lib/pagination.js';
import { listWords, snippet } from '../../lib/text.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { createChatsService } from '../chats/service.js';
import { assertCleanText, assertNotImpersonating, requireCompany } from '../marketplace/guards.js';
import { toJob, toQuestion } from '../marketplace/mappers.js';
import { notify } from '../notifications/service.js';

export const jobRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const chats = createChatsService(deps);
  app.addHook('onRequest', app.authenticate);

  /**
   * A job this person may see: open, from an active employer, and nobody blocked the other.
   * The employer also sees their own closed jobs. A job hidden by moderators is gone for everybody.
   */
  async function visibleJob(viewerId: string, id: string): Promise<JobRow> {
    const job = await db.jobs.byId(id, viewerId);
    if (!job || job.status === 'hidden') throw notFound('Job not found');
    if (job.ownerId !== viewerId) {
      if (job.status !== 'active') throw notFound('Job not found');
      const owner = await db.users.byId(job.ownerId);
      if (!owner || owner.status !== 'active' || (await db.blocks.between(viewerId, job.ownerId))) throw notFound('Job not found');
    }
    return job;
  }

  /** My own job (open or closed). Everybody else gets "not found", so nobody can probe other companies' jobs. */
  async function ownedJob(userId: string, id: string): Promise<JobRow> {
    const job = await db.jobs.byId(id, userId);
    if (!job || job.ownerId !== userId || job.status === 'hidden') throw notFound('Job not found');
    return job;
  }

  /* ----- browse ----- */

  app.get('/', { schema: { querystring: jobsQuerySchema, response: { 200: pageOf(jobSchema) } } }, async (req) => {
    const { cursor, limit: size, city, category, q } = req.query;
    const words = listWords(q);
    if (words === null) return { items: [], nextCursor: null }; // text with no usable word finds nothing (never everything)
    const rows = await db.jobs.list(req.userId, { cursor, limit: size, city, category, words });
    const page = toPage(rows, size);
    // "Views" = how many different people had the job in their list. The employer's own visits do not count.
    await db.jobs.recordViews(req.userId, page.items.filter((j) => j.ownerId !== req.userId).map((j) => j.id), nowIso());
    return { items: page.items.map((j) => toJob(j, req.userId)), nextCursor: page.nextCursor };
  });

  app.get('/:id', { schema: { params: idParamsSchema, response: { 200: jobSchema } } }, async (req) => {
    return toJob(await visibleJob(req.userId, req.params.id), req.userId);
  });

  /* ----- employer: post, close, delete ----- */

  app.post(
    '/',
    { config: limit(deps, 10, '1 hour'), schema: { body: createJobBodySchema, response: { 201: jobSchema } } },
    async (req, reply) => {
      const b = req.body;
      const company = await requireCompany(db, req.userId);
      assertNotImpersonating(b.title);
      assertCleanText(b.title, b.location, b.salary, b.language, ...b.perks);
      if ((await db.jobs.countActive(company.id)) >= marketplaceLimits.activeJobsPerCompany) {
        throw unprocessable('job_limit', 'You have too many open jobs. Close one first.');
      }
      const id = newId();
      const now = nowIso();
      await db.jobs.insert({
        id, companyId: company.id, title: b.title, city: b.city, location: b.location, category: b.category,
        salary: b.salary, payMonth: parseMonthlyPay(b.salary), accommodation: b.accommodation, perks: JSON.stringify(b.perks), language: b.language,
        status: 'active', createdAt: now, updatedAt: now,
      });
      reply.code(201);
      return toJob((await db.jobs.byId(id, req.userId))!, req.userId);
    },
  );

  /** Close a job (or open it again). The employer cannot re-open a job that moderators hid. */
  app.patch(
    '/:id',
    { config: limit(deps, 120, '1 hour'), schema: { params: idParamsSchema, body: updateJobBodySchema, response: { 200: jobSchema } } },
    async (req) => {
      const job = await ownedJob(req.userId, req.params.id);
      const next = req.body.status;
      if (next === 'active' && job.status !== 'active' && (await db.jobs.countActive(job.companyId)) >= marketplaceLimits.activeJobsPerCompany) {
        throw unprocessable('job_limit', 'You have too many open jobs. Close one first.');
      }
      await db.jobs.setStatus(job.id, next, nowIso());
      return toJob((await db.jobs.byId(job.id, req.userId))!, req.userId);
    },
  );

  app.delete('/:id', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const job = await ownedJob(req.userId, req.params.id);
    await db.jobs.remove(job.id); // its applications, questions and view marks go with it
    return { ok: true as const };
  });

  /* ----- worker: apply and message ----- */

  app.post(
    '/:id/apply',
    { config: limit(deps, 30, '1 hour'), schema: { params: idParamsSchema, body: applyBodySchema, response: { 201: applyResultSchema } } },
    async (req, reply) => {
      const job = await visibleJob(req.userId, req.params.id);
      if (job.ownerId === req.userId) throw unprocessable('own_job', 'You cannot apply to your own job');
      if (job.status !== 'active') throw unprocessable('job_closed', 'This job is closed');
      assertCleanText(req.body.note);
      const cv = await db.cvs.byUser(req.userId);
      if (!cv) throw unprocessable('cv_required', 'Complete your CV first');
      if (job.applicationStatus !== null) throw conflict('already_applied', 'You already applied to this job');

      // The employer gets a COPY of the CV as it is now. Later edits do not change what they already received.
      const snapshot: CvSnapshot = { fullName: cv.fullName, phone: cv.phone, legalStatus: cv.legalStatus, city: cv.city, skills: cv.skills };
      const now = nowIso();
      try {
        await db.transaction(async (tx) => {
          await tx.jobs.applications.insert({
            id: newId(), jobId: job.id, applicantId: req.userId, status: 'new', note: req.body.note,
            cv: JSON.stringify(snapshot), createdAt: now, updatedAt: now,
          });
          await notify(tx.notifications, {
            userId: job.ownerId, type: 'job_application', actorId: req.userId,
            target: { type: 'job', id: job.id }, data: { title: job.title },
          });
        });
      } catch (e) {
        // Two quick taps: the database allows one application per person and job.
        if ((await db.jobs.byId(job.id, req.userId))?.applicationStatus) throw conflict('already_applied', 'You already applied to this job');
        throw e;
      }
      reply.code(201);
      return { status: 'new' as const };
    },
  );

  /** Message the company about a job. The chat is marked "marketplace", so the app shows the scam warning. */
  app.post(
    '/:id/contact',
    { config: limit(deps, 30, '1 hour'), schema: { params: idParamsSchema, response: { 200: conversationSchema } } },
    async (req) => {
      const job = await visibleJob(req.userId, req.params.id);
      if (job.ownerId === req.userId) throw unprocessable('own_job', 'This is your own job');
      if (job.status !== 'active') throw unprocessable('job_closed', 'This job is closed');
      return chats.openMarketplace(req.userId, job.ownerId);
    },
  );

  /* ----- public questions and answers ----- */

  app.get(
    '/:id/questions',
    { schema: { params: idParamsSchema, response: { 200: z.object({ items: z.array(jobQuestionSchema) }) } } },
    async (req) => {
      const job = await visibleJob(req.userId, req.params.id);
      const [rows, hidden] = await Promise.all([db.jobs.questions.listForJob(job.id, 100), db.blocks.hiddenIds(req.userId)]);
      const skip = new Set(hidden);
      return { items: rows.filter((r) => !skip.has(r.authorId)).map(toQuestion) };
    },
  );

  app.post(
    '/:id/questions',
    { config: limit(deps, 30, '1 hour'), schema: { params: idParamsSchema, body: askQuestionBodySchema, response: { 201: jobQuestionSchema } } },
    async (req, reply) => {
      const job = await visibleJob(req.userId, req.params.id);
      if (job.status !== 'active') throw unprocessable('job_closed', 'This job is closed');
      if (job.ownerId === req.userId) throw unprocessable('own_job', 'Answer the questions instead of asking them');
      assertCleanText(req.body.text);
      if ((await db.jobs.questions.countByAuthor(job.id, req.userId)) >= marketplaceLimits.questionsPerPersonPerJob) {
        throw unprocessable('too_many_questions', 'You asked enough questions here. Please message the company.');
      }
      const id = newId();
      const now = nowIso();
      await db.transaction(async (tx) => {
        await tx.jobs.questions.insert({
          id, jobId: job.id, authorId: req.userId, text: req.body.text, answer: null, answeredAt: null, status: 'visible', createdAt: now,
        });
        await notify(tx.notifications, {
          userId: job.ownerId, type: 'job_question', actorId: req.userId,
          target: { type: 'job', id: job.id }, data: { title: job.title, snippet: snippet(req.body.text) },
        });
      });
      reply.code(201);
      return toQuestion((await db.jobs.questions.byId(id))!);
    },
  );

  /** Only the company that owns the job can answer, and only once. */
  app.post(
    '/:id/questions/:questionId/answer',
    { config: limit(deps, 60, '1 hour'), schema: { params: questionParamsSchema, body: answerQuestionBodySchema, response: { 200: jobQuestionSchema } } },
    async (req) => {
      const q = await db.jobs.questions.byId(req.params.questionId);
      if (!q || q.jobId !== req.params.id || q.status !== 'visible' || q.ownerId !== req.userId) throw notFound('Question not found');
      assertCleanText(req.body.text);
      const job = await db.jobs.byId(q.jobId, req.userId);
      if (!(await db.jobs.questions.setAnswer(q.id, req.body.text, nowIso()))) {
        throw conflict('already_answered', 'This question already has an answer');
      }
      await notify(db.notifications, {
        userId: q.authorId, type: 'job_answer', actorId: null, // answered in the company's name
        target: { type: 'job', id: q.jobId }, data: { title: job?.title ?? '', company: job?.companyName ?? '', snippet: snippet(req.body.text) },
      });
      return toQuestion((await db.jobs.questions.byId(q.id))!);
    },
  );

  /**
   * Only the person who asked can remove their question. The employer cannot delete questions,
   * so a bad employer cannot hide "Do I have to pay money?". (Abuse is handled by reporting the person.)
   */
  app.delete(
    '/:id/questions/:questionId',
    { config: limit(deps, 60, '1 hour'), schema: { params: questionParamsSchema, response: { 200: okSchema } } },
    async (req) => {
      const q = await db.jobs.questions.byId(req.params.questionId);
      if (!q || q.jobId !== req.params.id || q.status !== 'visible' || q.authorId !== req.userId) throw notFound('Question not found');
      await db.jobs.questions.hide(q.id);
      return { ok: true as const };
    },
  );
};
