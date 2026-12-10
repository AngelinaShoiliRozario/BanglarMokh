import {
  allowRequestBodySchema,
  createDocumentBodySchema,
  documentRequestSchema,
  documentRequestsResultSchema,
  documentSchema,
  documentsResultSchema,
  idParamsSchema,
  okSchema,
  renewDocumentBodySchema,
  shareOnApplyBodySchema,
  trustLimits,
  type DocumentKind,
  type DocumentRequest,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database, DocumentRow } from '../../db/index.js';
import { conflict, forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { addSeconds, nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { notify } from '../notifications/service.js';
import { DAY_SEC, dayOf, normalizeNumber, numberHashOf, textList, toDocument } from './common.js';

type WorkerRequestRow = NonNullable<Awaited<ReturnType<Database['papers']['requests']['ofWorker']>>>;

/** What the worker reads about a request: the company, the papers, until when, and every look. */
export async function toWorkerRequests(db: Database, rows: WorkerRequestRow[]): Promise<DocumentRequest[]> {
  const shares = await db.papers.shares.ofRequests(rows.map((r) => r.id));
  const views = await db.papers.views.usedOfShares(shares.map((s) => s.id));
  const kindOfShare = new Map(shares.map((s) => [s.id, s.kind as DocumentKind]));
  return rows.map((r) => {
    const mine = shares.filter((s) => s.requestId === r.id);
    const allStopped = mine.length > 0 && mine.every((s) => s.stoppedAt !== null);
    const mineIds = new Set(mine.map((s) => s.id));
    return {
      id: r.id,
      status: r.status as DocumentRequest['status'],
      kinds: textList(r.kinds) as DocumentKind[],
      company: { id: r.companyId, name: r.companyName, verified: r.companyVerifiedAt !== null },
      job: { id: r.jobId, title: r.jobTitle },
      createdAt: r.createdAt,
      answeredAt: r.answeredAt,
      shared: mine.map((s) => s.kind as DocumentKind),
      expiresAt: mine[0]?.expiresAt ?? null,
      stoppedAt: allStopped ? [...mine.map((s) => s.stoppedAt as string)].sort()[0] ?? null : null,
      views: views.filter((v) => mineIds.has(v.shareId)).map((v) => ({ kind: kindOfShare.get(v.shareId) as DocumentKind, at: v.usedAt as string })),
    };
  });
}

/** The private box of the logged-in person, and the requests that companies sent to them. Everything here belongs to ONE person. */
export const documentRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, vault } = deps;
  app.addHook('onRequest', app.authenticate);

  app.get('/me/documents', { schema: { response: { 200: documentsResultSchema } } }, async (req) => {
    const rows = await db.papers.documents.list(req.userId);
    return { items: rows.map(toDocument) };
  });

  app.post(
    '/me/documents',
    { config: limit(deps, 30, '1 hour'), schema: { body: createDocumentBodySchema, response: { 201: documentSchema } } },
    async (req, reply) => {
      const me = req.userId;
      const b = req.body;
      const now = nowIso();
      if ((await db.papers.documents.count(me)) >= trustLimits.documentsPerPerson) throw unprocessable('too_many_documents', 'You have added the most papers you can keep. Remove one first.');
      if (b.kind !== 'training' && (await db.papers.documents.byKind(me, b.kind))) throw conflict('document_exists', 'You already added this paper. Remove it first if you want to add it again.');

      const id = newId();
      // Only a NIF and a NISS are saved as numbers. Locked (so the person can choose "show the number"), plus a keyed hash and the last 3 characters.
      const number = (b.kind === 'nif' || b.kind === 'niss') && b.number ? normalizeNumber(b.number) : null;
      const row: DocumentRow = {
        id,
        userId: me,
        kind: b.kind,
        status: 'added',
        fileId: b.fileId,
        numberSealed: number ? vault.sealText('number', number, `doc:${id}`) : null,
        numberHash: number ? numberHashOf(deps, b.kind, number) : null,
        last3: number ? number.slice(-3) : null,
        validUntil: b.validUntil,
        checkedAt: null,
        checkedBy: null,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await db.transaction(async (tx) => {
          if (b.fileId && !(await tx.privateFiles.claim(b.fileId, me, 'vault', now))) throw unprocessable('bad_file', 'This photo cannot be used. Please add it again.');
          await tx.papers.documents.insert(row);
        });
      } catch (error) {
        // Two quick taps: the database allows one passport, one permit ... for each person, so the second insert fails.
        if (b.kind !== 'training' && (await db.papers.documents.byKind(me, b.kind))) throw conflict('document_exists', 'You already added this paper. Remove it first if you want to add it again.');
        throw error;
      }
      reply.code(201);
      return toDocument(row);
    },
  );

  /** Remove a paper and its photo for good. Every share of it ends at once. A checked "Work-ready" loses its tick when one of its papers goes. */
  app.delete('/me/documents/:id', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const me = req.userId;
    const doc = await db.papers.documents.ofUser(req.params.id, me);
    if (!doc) throw notFound('Paper not found');
    const now = nowIso();
    const file = doc.fileId ? await db.privateFiles.ofOwner(doc.fileId, me) : undefined;
    await db.transaction(async (tx) => {
      await tx.papers.documents.remove(doc.id, me); // its shares and looks go with it
      if (file) await tx.privateFiles.remove(file.id);
      if (['residence_permit', 'nif', 'niss'].includes(doc.kind)) {
        const level = await tx.verification.get(me, 'work_ready');
        if (level?.status === 'approved') await tx.verification.setStatus(level.id, 'expired', 'A paper was removed', now);
      }
    });
    if (file) await vault.remove(file.id).catch(() => undefined);
    return { ok: true as const };
  });

  /**
   * The permit (or another paper with an end date) is renewed: a new photo and a new last day take the place of the old ones.
   * The old photo is deleted and whoever could see it can no longer see it. A "Work-ready" tick that is still good stays until
   * its own end date, so the tick does not disappear while the new permit waits for a checker. The new paper is "added" (not
   * checked) until a person of the team has looked at it. Not while a checker is looking at a request of this person.
   */
  app.post(
    '/me/documents/:id/renew',
    { config: limit(deps, 20, '1 hour'), schema: { params: idParamsSchema, body: renewDocumentBodySchema, response: { 200: documentSchema } } },
    async (req) => {
      const me = req.userId;
      const now = nowIso();
      const doc = await db.papers.documents.ofUser(req.params.id, me);
      if (!doc) throw notFound('Paper not found');
      if (!['residence_permit', 'passport', 'driving_licence'].includes(doc.kind)) throw unprocessable('cannot_renew', 'This paper has no photo and end date to replace');
      const b = req.body;
      if (b.validUntil < dayOf(now)) throw unprocessable('bad_date', 'Please write the last day that is printed on the paper');
      if ((await db.verification.pendingLevels(me)).length > 0) throw conflict('check_pending', 'A checker is looking at your papers now. Please wait for the answer.');
      const oldFileId = doc.fileId;
      await db.transaction(async (tx) => {
        if (!(await tx.privateFiles.claim(b.fileId, me, 'vault', now))) throw unprocessable('bad_file', 'This photo cannot be used. Please add it again.');
        await tx.papers.documents.update(doc.id, me, { fileId: b.fileId, validUntil: b.validUntil, status: 'added', checkedAt: null, checkedBy: null }, now);
        await tx.papers.shares.stopForDocument(doc.id, now);
        if (oldFileId) await tx.privateFiles.remove(oldFileId);
      });
      if (oldFileId) await vault.remove(oldFileId).catch(() => undefined);
      return toDocument((await db.papers.documents.ofUser(doc.id, me))!);
    },
  );

  /* ----- what companies asked ----- */

  app.get('/me/document-requests', { schema: { response: { 200: documentRequestsResultSchema } } }, async (req) => {
    const rows = await db.papers.requests.forWorker(req.userId, 100);
    return { items: await toWorkerRequests(db, rows) };
  });

  /** "Allow": the worker picks the papers (a part of what was asked) and the days. One row is written for each paper. */
  app.post(
    '/me/document-requests/:id/allow',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: allowRequestBodySchema, response: { 200: documentRequestSchema } } },
    async (req) => {
      const me = req.userId;
      const request = await db.papers.requests.byId(req.params.id);
      if (!request || request.workerId !== me) throw notFound('Request not found');
      if (request.status !== 'pending') throw conflict('already_answered', 'You already answered this request');

      const company = await db.companies.byId(request.companyId);
      if (!company || !company.verifiedAt || company.suspendedAt) throw conflict('company_not_verified', 'This company is not verified any more');

      const asked = textList(request.kinds);
      const kinds = [...new Set(req.body.kinds)];
      if (kinds.some((k) => !asked.includes(k))) throw unprocessable('not_asked', 'You can only share the papers that were asked for');
      const docs: DocumentRow[] = [];
      for (const kind of kinds) {
        const d = await db.papers.documents.byKind(me, kind);
        if (!d || (d.fileId === null && d.numberSealed === null)) throw unprocessable('missing_document', 'Add this paper to your Documents first', { kind });
        docs.push(d);
      }

      const now = nowIso();
      const expiresAt = addSeconds(now, req.body.days * DAY_SEC);
      await db.transaction(async (tx) => {
        if (!(await tx.papers.requests.answer(request.id, me, 'allowed', now))) throw conflict('already_answered', 'You already answered this request');
        await tx.papers.shares.insertMany(
          docs.map((d) => ({
            id: newId(), requestId: request.id, documentId: d.id, showNumber: req.body.showNumbers && d.numberSealed ? 1 : 0, expiresAt, stoppedAt: null, createdAt: now,
          })),
        );
      });
      const job = await db.jobs.basic(request.jobId);
      await notify(db.notifications, { userId: company.ownerId, type: 'document_request', actorId: me, target: { type: 'document_request', id: request.id }, data: { title: job?.title ?? '', status: 'allowed' } });
      const row = await db.papers.requests.ofWorker(request.id, me);
      return (await toWorkerRequests(db, [row!]))[0]!;
    },
  );

  /**
   * "Share my papers with this job" in the same step as applying. The worker says yes to exactly the papers that the job lists,
   * for 7, 14 or 30 days. It works like an answered request (so the worker can read the log and stop it), but numbers stay hidden:
   * the company sees only the last 3 characters unless the worker answers a request and chooses to show them.
   */
  app.post(
    '/me/document-requests/on-apply',
    { config: limit(deps, 30, '1 hour'), schema: { body: shareOnApplyBodySchema, response: { 201: documentRequestSchema } } },
    async (req, reply) => {
      const me = req.userId;
      const b = req.body;
      const job = await db.jobs.basic(b.jobId);
      if (!job || !(await db.jobs.applications.exists(job.id, me))) throw unprocessable('apply_first', 'Apply for this job first');
      const company = await db.companies.byId(job.companyId);
      if (!company || !company.verifiedAt || company.suspendedAt) throw conflict('company_not_verified', 'Only a verified company can see your papers');
      if ((await db.blocks.between(me, company.ownerId)) || (await db.users.byId(company.ownerId))?.status !== 'active') throw notFound('Job not found');

      const listed = textList((await db.checks.jobRequirements.get(job.id))?.docs ?? '[]');
      const kinds = [...new Set(b.kinds)];
      if (kinds.some((k) => !listed.includes(k))) throw unprocessable('not_listed', 'You can only share the papers that this job lists');
      const docs: DocumentRow[] = [];
      for (const kind of kinds) {
        const d = await db.papers.documents.byKind(me, kind);
        if (!d || (d.fileId === null && d.numberSealed === null)) throw unprocessable('missing_document', 'Add this paper to your Documents first', { kind });
        docs.push(d);
      }

      const now = nowIso();
      const state = await db.papers.requests.stateForJob(me, job.id, now);
      if (state.pending) throw conflict('request_open', 'This company already asked you for papers. Please answer that request.');
      if (state.shared) throw conflict('already_shared', 'You already share papers with this job. Stop that first to change it.');

      const id = newId();
      const expiresAt = addSeconds(now, b.days * DAY_SEC);
      await db.transaction(async (tx) => {
        await tx.papers.requests.insert({ id, companyId: company.id, jobId: job.id, workerId: me, kinds: JSON.stringify(kinds), status: 'allowed', createdAt: now, answeredAt: now });
        await tx.papers.shares.insertMany(docs.map((d) => ({ id: newId(), requestId: id, documentId: d.id, showNumber: 0, expiresAt, stoppedAt: null, createdAt: now })));
      });
      await notify(db.notifications, { userId: company.ownerId, type: 'document_request', actorId: me, target: { type: 'document_request', id }, data: { title: job.title, status: 'allowed' } });
      reply.code(201);
      return (await toWorkerRequests(db, [(await db.papers.requests.ofWorker(id, me))!]))[0]!;
    },
  );

  app.post('/me/document-requests/:id/decline', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: documentRequestSchema } } }, async (req) => {
    const me = req.userId;
    const request = await db.papers.requests.ofWorker(req.params.id, me);
    if (!request) throw notFound('Request not found');
    if (!(await db.papers.requests.answer(request.id, me, 'declined', nowIso()))) throw conflict('already_answered', 'You already answered this request');
    const company = await db.companies.byId(request.companyId);
    if (company) await notify(db.notifications, { userId: company.ownerId, type: 'document_request', actorId: me, target: { type: 'document_request', id: request.id }, data: { title: request.jobTitle, status: 'declined' } });
    return (await toWorkerRequests(db, [(await db.papers.requests.ofWorker(request.id, me))!]))[0]!;
  });

  /** "Stop": the access ends now. Only the worker the request belongs to can do it. */
  app.post('/me/document-requests/:id/stop', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: documentRequestSchema } } }, async (req) => {
    const me = req.userId;
    const request = await db.papers.requests.ofWorker(req.params.id, me);
    if (!request) throw notFound('Request not found');
    if (request.status !== 'allowed') throw forbidden('There is nothing to stop', 'nothing_to_stop');
    await db.papers.shares.stopRequest(request.id, me, nowIso());
    return (await toWorkerRequests(db, [(await db.papers.requests.ofWorker(request.id, me))!]))[0]!;
  });
};
