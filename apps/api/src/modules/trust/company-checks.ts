import {
  changeCompanyKindBodySchema,
  companyTrustSchema,
  idParamsSchema,
  myCompanyChecksSchema,
  submitCompanyCheckBodySchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CompanyCheckRow } from '../../db/index.js';
import { conflict, forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { requireCompany } from '../marketplace/guards.js';
import { buildCompanyTrust, buildMyCompanyChecks, checkState, refreshCompany, requiredOf, RENEW_DAYS } from './company-state.js';
import { DAY_SEC, dayOf } from './common.js';

export const companyCheckRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, vault } = deps;
  app.addHook('onRequest', app.authenticate);

  app.get('/companies/mine/checks', { schema: { response: { 200: myCompanyChecksSchema } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    return buildMyCompanyChecks(db, c);
  });

  /** Company or agency. An agency must also show its licence, so changing the kind can take the mark away until it is checked. */
  app.put('/companies/mine/kind', { config: limit(deps, 5, '1 day'), schema: { body: changeCompanyKindBodySchema, response: { 200: myCompanyChecksSchema } } }, async (req) => {
    const c = await requireCompany(db, req.userId);
    if (c.suspendedAt) throw forbidden('This company is being reviewed', 'company_suspended');
    const now = nowIso();
    if (req.body.kind !== c.kind) {
      await db.transaction(async (tx) => {
        await tx.companies.setKind(c.id, req.body.kind, now);
        await refreshCompany(tx, c.id, now);
      });
    }
    return buildMyCompanyChecks(db, (await db.companies.byId(c.id))!);
  });

  app.post('/companies/mine/checks', { config: limit(deps, 20, '1 day'), schema: { body: submitCompanyCheckBodySchema, response: { 201: myCompanyChecksSchema } } }, async (req, reply) => {
    const c = await requireCompany(db, req.userId);
    if (c.suspendedAt) throw forbidden('This company is being reviewed', 'company_suspended');
    const b = req.body;
    const now = nowIso();
    if (!requiredOf(c.kind).includes(b.kind)) throw unprocessable('not_needed', 'This check is not needed for your page');

    const rows = await db.checks.companyChecks.list(c.id);
    if (rows.some((r) => r.kind === b.kind && r.status === 'pending')) throw conflict('already_pending', 'A checker has not looked at your last one yet');
    const state = checkState(rows, b.kind, now);
    const renewFrom = new Date(Date.now() + RENEW_DAYS * DAY_SEC * 1000).toISOString();
    if (state.status === 'ok' && (state.expiresAt === null || state.expiresAt > renewFrom)) throw conflict('already_checked', 'This check is done and still good');

    const id = newId();
    const row: CompanyCheckRow = {
      id, companyId: c.id, kind: b.kind, status: 'pending', codeSealed: null, licenceNo: null, fileId: null, selfieFileId: null, idFileId: null,
      validUntil: null, submittedAt: now, checkedAt: null, checkedBy: null, expiresAt: null, remindedAt: null, note: '', createdAt: now, updatedAt: now,
    };
    const files: string[] = [];
    switch (b.kind) {
      case 'nipc':
        if (!c.nipc) throw unprocessable('nipc_missing', 'Add your company tax number (NIPC) to your page first');
        break;
      case 'registry':
        row.codeSealed = vault.sealText('code', b.code, `check:${id}`);
        break;
      case 'tax':
      case 'social_security': {
        const today = dayOf(now);
        const last = dayOf(new Date(Date.now() + 2 * 365 * DAY_SEC * 1000).toISOString());
        if (b.validUntil < today || b.validUntil > last) throw unprocessable('bad_date', 'Please write the last day that is printed on the paper');
        row.fileId = b.fileId;
        row.validUntil = b.validUntil;
        files.push(b.fileId);
        break;
      }
      case 'contact_person':
        if (b.selfieFileId === b.idFileId) throw unprocessable('same_photo', 'The selfie and the photo of the paper must be two different photos');
        row.selfieFileId = b.selfieFileId;
        row.idFileId = b.idFileId;
        files.push(b.selfieFileId, b.idFileId);
        break;
      case 'licence':
        row.licenceNo = b.licenceNo.replace(/\s+/g, ' ').trim(); // as typed: it is shown on the page, so a worker can find it in the official list
        break;
    }
    try {
      await db.transaction(async (tx) => {
        for (const f of files) {
          if (!(await tx.privateFiles.claim(f, req.userId, 'check', now))) throw unprocessable('bad_file', 'One of the photos cannot be used. Please take it again.');
        }
        await tx.checks.companyChecks.submit(row);
      });
    } catch (error) {
      // Two quick taps: only one check of a kind may wait at a time, so the second insert fails.
      if (await db.checks.companyChecks.pending(c.id, b.kind)) throw conflict('already_pending', 'A checker has not looked at your last one yet');
      throw error;
    }
    reply.code(201);
    return buildMyCompanyChecks(db, c);
  });

  /** The checks of any company or agency, with their dates, for the company page. Only what was checked, never a paper. */
  app.get('/companies/:id/trust', { schema: { params: idParamsSchema, response: { 200: companyTrustSchema } } }, async (req) => {
    const c = await db.companies.byId(req.params.id);
    if (!c) throw notFound('Company not found');
    return buildCompanyTrust(db, c);
  });
};
