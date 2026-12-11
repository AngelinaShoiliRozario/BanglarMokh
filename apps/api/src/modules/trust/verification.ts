import {
  myVerificationSchema,
  submitIdBodySchema,
  trustLimits,
  type LevelState,
  type MyVerification,
  type VerificationLevel,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database, VerificationRow } from '../../db/index.js';
import { conflict, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { DAY_SEC, dayOf, normalizeNumber, numberHashOf } from './common.js';

/**
 * Level 2 (ID) and level 3 (Work-ready). The person sends the papers, a trained checker looks at them (see staff.ts).
 * Nothing here can give a tick: it only puts a request in the checker's list.
 */

const NONE: LevelState = { status: 'none', checkedAt: null, expiresAt: null, last3: null, note: null, renewing: false };

/** What the person sees about one level. A tick whose end date has passed already reads "expired", even before the hourly job ran. */
export function levelStateOf(row: VerificationRow | undefined, now: string, renewing = false): LevelState {
  if (!row) return NONE;
  const status = row.status === 'approved' && row.expiresAt !== null && row.expiresAt <= now ? 'expired' : (row.status as LevelState['status']);
  return {
    status,
    checkedAt: row.decidedAt,
    expiresAt: row.expiresAt,
    last3: row.last3,
    // The reason of a refusal is written for the person. The reason of a taken-back tick is for the team only.
    note: (status === 'rejected' || status === 'expired') && row.note ? row.note : null,
    renewing: renewing && status === 'approved',
  };
}

/** The whole "My checks" screen in one answer. */
export async function buildMyVerification(db: Database, user: { id: string; createdAt: string }, referencesOn: boolean): Promise<MyVerification> {
  const now = nowIso();
  const [rows, waiting, docs, confirmed] = await Promise.all([
    db.verification.forUser(user.id, now),
    db.verification.pendingLevels(user.id),
    db.papers.documents.list(user.id),
    referencesOn ? db.checks.references.confirmedCount(user.id) : Promise.resolve(0),
  ]);
  const id = levelStateOf(rows.find((r) => r.level === 'id'), now, waiting.includes('id'));
  const workReady = levelStateOf(rows.find((r) => r.level === 'work_ready'), now, waiting.includes('work_ready'));
  const has = (kind: string): boolean => docs.some((d) => d.kind === kind);
  const items = [
    { key: 'id' as const, done: id.status === 'approved' },
    { key: 'residence_permit' as const, done: has('residence_permit') },
    { key: 'nif' as const, done: has('nif') },
    { key: 'niss' as const, done: has('niss') },
  ];
  const soon = new Date(Date.now() + trustLimits.permitReminderDays * DAY_SEC * 1000).toISOString();
  return {
    phone: { at: user.createdAt },
    id,
    workReady,
    workReadyProgress: { done: items.filter((i) => i.done).length, total: items.length, items },
    references: { confirmed, needed: trustLimits.referencesNeeded },
    permitEndsSoon: workReady.status === 'approved' && workReady.expiresAt !== null && workReady.expiresAt <= soon,
  };
}

/** Why a "Work-ready" request cannot be sent yet. An empty list means it can. */
export async function workReadyGaps(db: Database, userId: string, now: string): Promise<string[]> {
  const gaps: string[] = [];
  const id = levelStateOf(await db.verification.get(userId, 'id'), now);
  if (id.status !== 'approved') gaps.push('id');
  const docs = await db.papers.documents.list(userId);
  const permit = docs.find((d) => d.kind === 'residence_permit');
  if (!permit || !permit.fileId) gaps.push('residence_permit');
  else if (!permit.validUntil || permit.validUntil < dayOf(now)) gaps.push('residence_permit_expired');
  if (!docs.some((d) => d.kind === 'nif')) gaps.push('nif');
  if (!docs.some((d) => d.kind === 'niss')) gaps.push('niss');
  return gaps;
}

export const verificationRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  app.addHook('onRequest', app.authenticate);

  app.get('/me/verification', { schema: { response: { 200: myVerificationSchema } } }, async (req) => {
    const me = await db.users.byId(req.userId);
    return buildMyVerification(db, me!, deps.config.features.references);
  });

  /** Level 2: a selfie and a photo of the passport or residence card. A checker compares them. */
  app.post('/me/verification/id', { config: limit(deps, 5, '1 day'), schema: { body: submitIdBodySchema, response: { 201: myVerificationSchema } } }, async (req, reply) => {
    const me = req.userId;
    const b = req.body;
    const now = nowIso();
    await assertCanSubmit(db, me, 'id', now);
    if (b.selfieFileId === b.idFileId) throw unprocessable('same_photo', 'The selfie and the photo of the paper must be two different photos');

    const number = normalizeNumber(b.number);
    const row: VerificationRow = {
      id: newId(),
      userId: me,
      level: 'id',
      status: 'pending',
      paper: b.paper,
      numberHash: numberHashOf(deps, `idpaper:${b.paper}`, number),
      last3: number.slice(-3),
      selfieFileId: b.selfieFileId,
      idFileId: b.idFileId,
      submittedAt: now,
      decidedAt: null,
      decidedBy: null,
      expiresAt: null,
      remindedAt: null,
      note: '',
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction(async (tx) => {
      // The photos must be this person's own, from the check box, and not used before.
      if (!(await tx.privateFiles.claim(b.selfieFileId, me, 'check', now)) || !(await tx.privateFiles.claim(b.idFileId, me, 'check', now))) {
        throw unprocessable('bad_file', 'One of the photos cannot be used. Please take it again.');
      }
      await tx.verification.submit(row);
    });
    reply.code(201);
    return buildMyVerification(db, (await db.users.byId(me))!, deps.config.features.references);
  });

  /** Level 3: the residence permit, the NIF and the NISS are already in the box. A checker reads the permit and saves its end date. */
  app.post('/me/verification/work-ready', { config: limit(deps, 5, '1 day'), schema: { response: { 201: myVerificationSchema } } }, async (req, reply) => {
    const me = req.userId;
    const now = nowIso();
    await assertCanSubmit(db, me, 'work_ready', now);
    const gaps = await workReadyGaps(db, me, now);
    if (gaps.length > 0) throw unprocessable('not_ready', 'Add the missing papers first', { missing: gaps });
    const row: VerificationRow = {
      id: newId(), userId: me, level: 'work_ready', status: 'pending', paper: null, numberHash: null, last3: null, selfieFileId: null, idFileId: null,
      submittedAt: now, decidedAt: null, decidedBy: null, expiresAt: null, remindedAt: null, note: '', createdAt: now, updatedAt: now,
    };
    await db.transaction(async (tx) => {
      await tx.verification.submit(row);
    });
    reply.code(201);
    return buildMyVerification(db, (await db.users.byId(me))!, deps.config.features.references);
  });
};

/**
 * One request at a time for each level. While a tick is good no new request is needed, except in the last days (the same
 * window as the reminder): then the person may send the new permit and the tick stays until the checker accepts it.
 */
async function assertCanSubmit(db: Database, userId: string, level: VerificationLevel, now: string): Promise<void> {
  const rows = await db.verification.ofLevel(userId, level);
  if (rows.some((r) => r.status === 'pending')) throw conflict('already_pending', 'A checker has not looked at your last request yet');
  if (rows.some((r) => r.status === 'revoked')) throw conflict('check_revoked', 'This tick was taken back. Please contact us.');
  const good = rows.find((r) => r.status === 'approved' && (r.expiresAt === null || r.expiresAt > now));
  if (!good) return;
  const windowEnd = new Date(Date.parse(now) + trustLimits.permitReminderDays * DAY_SEC * 1000).toISOString();
  if (good.expiresAt === null || good.expiresAt > windowEnd) throw conflict('already_checked', 'This check is done and still good');
}
