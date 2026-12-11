import {
  companyRequestSchema,
  companyRequestsResultSchema,
  createDocumentRequestBodySchema,
  idParamsSchema,
  okSchema,
  sharedBundlesResultSchema,
  trustLimits,
  viewLinkSchema,
  viewTokenParamsSchema,
  type DocumentKind,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AppError, conflict, forbidden, notFound, tooMany, unprocessable } from '../../lib/errors.js';
import { randomToken, sha256Hex } from '../../lib/crypto.js';
import { newId } from '../../lib/ids.js';
import { addSeconds, nowIso } from '../../lib/time.js';
import { MarkError, markedCopy, numberCard } from '../../lib/watermark.js';
import { limit } from '../../plugins/security.js';
import { requireCompany } from '../marketplace/guards.js';
import { notify } from '../notifications/service.js';
import { dayOf, plainWords, textList } from './common.js';

/** A short link works for 5 minutes and for one look. */
const VIEW_LINK_SEC = 300;
export const hashViewToken = (token: string): string => sha256Hex(`private-view:${token}`);

/**
 * The company side: ask for papers for one job, read the papers the worker allowed, and look at a MARKED COPY.
 * The company never gets the real file. Every look is written in the log that the worker can read (no address is saved).
 */
export const sharingRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, vault } = deps;
  app.addHook('onRequest', app.authenticate);

  /** The company of this person, and only when it may ask: checked and not suspended. */
  async function askingCompany(userId: string) {
    const c = await requireCompany(db, userId);
    if (c.suspendedAt) throw forbidden('This company is suspended until a person has looked at the case', 'company_suspended');
    if (!c.verifiedAt) throw forbidden('Only a verified company can ask for papers', 'company_not_verified');
    return c;
  }

  app.post(
    '/companies/mine/document-requests',
    { config: limit(deps, 60, '1 hour'), schema: { body: createDocumentRequestBodySchema, response: { 201: companyRequestSchema } } },
    async (req, reply) => {
      const me = req.userId;
      const c = await askingCompany(me);
      const b = req.body;

      const job = await db.jobs.basic(b.jobId);
      // Another company's job, or a person who did not apply for it, both look like "not found".
      if (!job || job.companyId !== c.id) throw notFound('Job not found');
      if (!(await db.jobs.applications.exists(job.id, b.workerId))) throw notFound('Applicant not found');
      const worker = await db.users.byId(b.workerId);
      if (!worker || worker.status !== 'active' || (await db.blocks.hiddenIds(me)).includes(worker.id)) throw notFound('Applicant not found');

      // A company can ask only for the papers that its own job lists.
      const listed = textList((await db.checks.jobRequirements.get(job.id))?.docs ?? '[]');
      const kinds = [...new Set(b.kinds)];
      if (kinds.length === 0 || kinds.some((k) => !listed.includes(k))) throw unprocessable('not_listed', 'You can only ask for the papers that your job lists');

      const now = nowIso();
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      if ((await db.papers.requests.countSince(c.id, since)) >= trustLimits.requestsPerCompanyPerDay) throw tooMany('You sent many requests today. Please try again tomorrow.');

      const id = newId();
      try {
        await db.papers.requests.insert({ id, companyId: c.id, jobId: job.id, workerId: worker.id, kinds: JSON.stringify(kinds), status: 'pending', createdAt: now, answeredAt: null });
      } catch (error) {
        // Two quick taps (or an open request): the database allows one open request for each job and person.
        const open = (await db.papers.requests.forCompany(c.id, 200)).some((r) => r.jobId === job.id && r.workerId === worker.id && r.status === 'pending');
        if (open) throw conflict('request_open', 'You already asked this person for this job. Please wait for the answer.');
        throw error;
      }
      await notify(db.notifications, { userId: worker.id, type: 'document_request', target: { type: 'document_request', id }, data: { company: c.name, title: job.title, status: 'pending' } });
      reply.code(201);
      return { id, status: 'pending' as const, kinds: kinds as DocumentKind[], worker: { id: worker.id, name: worker.name }, job: { id: job.id, title: job.title }, createdAt: now };
    },
  );

  app.get('/companies/mine/document-requests', { schema: { response: { 200: companyRequestsResultSchema } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    const rows = await db.papers.requests.forCompany(c.id, 100);
    return {
      items: rows.map((r) => ({
        id: r.id,
        status: r.status as 'pending' | 'allowed' | 'declined' | 'withdrawn',
        kinds: textList(r.kinds) as DocumentKind[],
        worker: { id: r.workerId, name: r.workerName },
        job: { id: r.jobId, title: r.jobTitle },
        createdAt: r.createdAt,
      })),
    };
  });

  /** Take back a request that nobody answered yet. */
  app.delete('/companies/mine/document-requests/:id', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    if (!(await db.papers.requests.withdraw(req.params.id, c.id, nowIso()))) throw notFound('Request not found');
    return { ok: true as const };
  });

  /** The papers that workers allowed this company to see, right now. Never the files, never a full number the worker did not agree to show. */
  app.get('/companies/mine/shared-papers', { schema: { response: { 200: sharedBundlesResultSchema } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    if (!c.verifiedAt || c.suspendedAt) return { items: [] };
    const rows = await db.papers.shares.liveForCompany(c.id, nowIso());
    const bundles = new Map<string, ReturnType<typeof newBundle>>();
    function newBundle(r: (typeof rows)[number]) {
      return {
        requestId: r.requestId,
        worker: { id: r.workerId, name: r.workerName, avatarUrl: r.workerAvatarUrl },
        job: { id: r.jobId, title: r.jobTitle },
        expiresAt: r.expiresAt,
        items: [] as Array<{ shareId: string; kind: DocumentKind; status: 'added' | 'checked' | 'rejected' | 'expired'; last3: string | null; validUntil: string | null; checkedAt: string | null; canView: boolean; numberShown: boolean }>,
      };
    }
    for (const r of rows) {
      const bundle = bundles.get(r.requestId) ?? newBundle(r);
      bundles.set(r.requestId, bundle);
      const numberShown = r.showNumber === 1 && r.numberSealed !== null;
      bundle.items.push({
        shareId: r.shareId,
        kind: r.kind as DocumentKind,
        status: r.status as 'added' | 'checked' | 'rejected' | 'expired',
        last3: r.last3,
        validUntil: r.validUntil,
        checkedAt: r.checkedAt,
        canView: r.fileId !== null || numberShown,
        numberShown,
      });
    }
    return { items: [...bundles.values()] };
  });

  /** A link for ONE look at ONE paper: it works 5 minutes, only for this person, and only once. */
  app.post('/companies/mine/shares/:id/view', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: viewLinkSchema } } }, async (req) => {
    const me = req.userId;
    const c = await askingCompany(me);
    const now = nowIso();
    const share = await db.papers.shares.liveOfCompany(req.params.id, c.id, now);
    if (!share) throw notFound('Paper not found');
    if (share.fileId === null && !(share.showNumber === 1 && share.numberSealed !== null)) throw unprocessable('nothing_to_view', 'The worker did not agree to show this');
    const token = randomToken(24);
    const expiresAt = addSeconds(now, VIEW_LINK_SEC);
    await db.papers.views.insert({ id: newId(), shareId: share.shareId, viewerId: me, tokenHash: hashViewToken(token), expiresAt, usedAt: null, createdAt: now });
    return { token, expiresAt };
  });

  /** The marked copy itself. The link is used up by this call. Every wrong case answers the same "not found". */
  app.get('/companies/mine/private-view/:token', { config: limit(deps, 60, '1 hour'), schema: { params: viewTokenParamsSchema } }, async (req, reply) => {
    const me = req.userId;
    const now = nowIso();
    const link = await db.papers.views.byTokenHash(hashViewToken(req.params.token));
    if (!link || link.viewerId !== me) throw notFound('Not found');
    if (!(await db.papers.views.consume(link.id, me, now))) throw notFound('Not found');

    const c = await db.companies.byOwner(me);
    if (!c || !c.verifiedAt || c.suspendedAt) throw notFound('Not found');
    const share = await db.papers.shares.liveOfCompany(link.shareId, c.id, now); // stopped or over in the last minutes: gone
    if (!share) throw notFound('Not found');

    const label = `${plainWords(c.name, 40)} · ${dayOf(now)} · ${share.shareId.slice(0, 8)}`;
    let image: Buffer;
    try {
      if (share.fileId) {
        const file = await db.privateFiles.byId(share.fileId);
        if (!file) throw notFound('Not found');
        image = await markedCopy(await vault.get(file.id, file.wrappedKey, file.keyVersion), label);
      } else if (share.showNumber === 1 && share.numberSealed) {
        image = await numberCard(share.kind.replace('_', ' ').toUpperCase(), vault.openText('number', share.numberSealed, `doc:${share.documentId}`), label);
      } else {
        throw notFound('Not found');
      }
    } catch (error) {
      if (error instanceof MarkError) throw new AppError(503, 'mark_unavailable', 'This paper cannot be shown right now');
      throw error;
    }
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', 'inline')
      .send(image);
  });
};
