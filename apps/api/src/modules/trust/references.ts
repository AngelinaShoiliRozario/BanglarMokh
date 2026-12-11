import {
  answerReferenceBodySchema,
  createReferenceBodySchema,
  idParamsSchema,
  myReferencesSchema,
  okSchema,
  referenceInviteSchema,
  referenceSchema,
  referenceTokenParamsSchema,
  trustLimits,
  type Reference,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/index.js';
import { hmacHex, randomToken, sha256Hex } from '../../lib/crypto.js';
import { AppError, conflict, notFound, tooMany, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { normalizePhone } from '../../lib/phone.js';
import { addSeconds, nowIso } from '../../lib/time.js';
import { SmsError } from '../../providers/sms.js';
import { limit } from '../../plugins/security.js';
import { notify } from '../notifications/service.js';
import { DAY_SEC } from './common.js';

export const hashReferenceToken = (token: string): string => sha256Hex(`reference:${token}`);

/**
 * The name goes into an SMS that arrives from our sender, so it is cleaned first: letters, spaces, hyphens and apostrophes only.
 * (No dots, colons or slashes: a person cannot turn their own name into a web address and send it to a stranger.)
 */
export function smsSafeName(name: string): string {
  const clean = name.normalize('NFKC').replace(/[^\p{L}\p{M} '’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return clean.length >= 2 ? clean : 'Someone';
}

type ListRow = Awaited<ReturnType<Database['checks']['references']['listOf']>>[number];

function toReference(r: Pick<ListRow, 'id' | 'workId' | 'refereeName' | 'status' | 'relation' | 'createdAt' | 'expiresAt' | 'answeredAt' | 'employer'>, now: string): Reference {
  // A link that nobody answered in time is "expired" even before the hourly clean-up has run.
  const status = r.status === 'sent' && r.expiresAt <= now ? 'expired' : r.status;
  return {
    id: r.id,
    workId: r.workId,
    employer: r.employer,
    refereeName: r.refereeName,
    status: status as Reference['status'],
    relation: r.relation as Reference['relation'],
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    confirmedAt: status === 'confirmed' ? r.answeredAt : null,
  };
}

/**
 * Level 4: a person who worked with you confirms a job. The app sends the referee an SMS link; they answer on a page that needs no login.
 * Safe by design: the referee's number is used once to send the SMS and is NOT kept (only a keyed hash, to refuse the same phone twice);
 * the link holds a long secret; family is not a reference; one reference for each company; nobody can flood a phone with SMS.
 */
export const referenceRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, config } = deps;
  app.addHook('onRequest', app.authenticate);

  app.get('/me/references', { schema: { response: { 200: myReferencesSchema } } }, async (req) => {
    const rows = await db.checks.references.listOf(req.userId);
    const now = nowIso();
    const items = rows.map((r) => toReference(r, now));
    return { items, confirmed: items.filter((i) => i.status === 'confirmed').length, needed: trustLimits.referencesNeeded };
  });

  app.post(
    '/me/references',
    { config: limit(deps, 10, '1 day'), schema: { body: createReferenceBodySchema, response: { 201: referenceSchema } } },
    async (req, reply) => {
      const me = req.userId;
      const b = req.body;
      const work = (await db.profile.work.list(me)).find((w) => w.id === b.workId);
      if (!work) throw notFound('Job not found');
      const phone = normalizePhone(b.country, b.number);
      if (!phone) throw unprocessable('invalid_phone', 'Please enter a valid mobile number');
      const refereeHash = hmacHex(config.keys.phone, phone.e164);
      const user = await db.users.byId(me);
      if (!user) throw notFound('Person not found');
      if (user.phoneHash === refereeHash) throw unprocessable('own_number', 'A reference must come from another person');

      if ((await db.checks.references.countOf(me)) >= trustLimits.referencesPerPerson) throw unprocessable('too_many_references', 'You have asked for the most references you can keep. Remove one first.');
      const live = await db.checks.references.liveEmployers(me);
      const employer = work.employer.trim().toLowerCase();
      if (live.some((l) => l.workId === work.id)) throw conflict('work_has_reference', 'You already asked for a reference for this job');
      if (live.some((l) => l.employer.trim().toLowerCase() === employer)) throw conflict('employer_has_reference', 'One reference for each company is enough. Ask someone from another company.');
      if ((await db.checks.references.phoneUsedFor(me, refereeHash)) > 0) throw conflict('phone_used', 'This phone number already gave you a reference. Ask someone else.');

      const now = nowIso();
      // Nobody can be flooded: a phone gets a few requests in a week, from all people together.
      if ((await db.checks.references.countForReferee(refereeHash, addSeconds(now, -7 * DAY_SEC))) >= trustLimits.referenceAsksPerPhoneWeek) {
        throw tooMany('This person was asked several times already. Please try again next week.', 86_400);
      }
      // The same daily budget as the login codes, so bots cannot run up the SMS bill with references.
      const sentToday = (await db.auth.otp.countAllSince(addSeconds(now, -DAY_SEC))) + (await db.checks.references.countSince(addSeconds(now, -DAY_SEC)));
      if (sentToday >= config.smsDailyLimit) throw new AppError(503, 'sms_limit', 'We cannot send messages right now. Please try again later.');

      const token = randomToken(24);
      const id = newId();
      const row = { id, userId: me, workId: work.id, refereeName: b.refereeName, refereeHash, tokenHash: hashReferenceToken(token), status: 'sent', relation: null, createdAt: now, expiresAt: addSeconds(now, trustLimits.referenceDays * DAY_SEC), answeredAt: null };
      try {
        await db.checks.references.insert(row);
      } catch (error) {
        // Two quick taps: the database allows one live reference for each job.
        if ((await db.checks.references.liveEmployers(me)).some((l) => l.workId === work.id)) throw conflict('work_has_reference', 'You already asked for a reference for this job');
        throw error;
      }
      try {
        // Plain letters only, so the message stays one cheap SMS. The link is the only way in, and it holds a long secret.
        await deps.sms.send(phone.e164, `BanglarMokh: ${smsSafeName(user.name)} indicou o seu nome como referencia de trabalho. Confirme em 1 minuto, sem criar conta: ${config.publicWebUrl}/r/${token}`);
      } catch (error) {
        await db.checks.references.remove(id, me); // nothing was sent, so nothing counts
        const why = error instanceof SmsError ? { reason: error.reason, status: error.status } : { reason: 'unknown' };
        req.log.error(why, '[sms] sending a reference request failed');
        throw new AppError(503, 'sms_failed', 'We could not send the message. Please try again in a moment.');
      }
      reply.code(201);
      return toReference({ ...row, employer: work.employer }, now);
    },
  );

  /** Take a request back (the link stops working), or remove a reference. If it was the only confirmation of the job, the job is no longer "confirmed". */
  app.delete('/me/references/:id', { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const mine = (await db.checks.references.listOf(req.userId)).find((r) => r.id === req.params.id);
    if (!mine || !(await db.checks.references.remove(mine.id, req.userId))) throw notFound('Reference not found');
    if (mine.status === 'confirmed' && (await db.checks.references.confirmedForWork(mine.workId)) === 0) await db.profile.work.setConfirmed(mine.workId, null);
    return { ok: true as const };
  });
};

/**
 * The page of the person who is asked. No login: the long secret in the link is the key.
 * A wrong, answered or old link always gives the same answer. The address of the person who opens it is not saved.
 */
export const publicReferenceRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
  });

  async function openInvite(token: string) {
    const row = await db.checks.references.inviteByTokenHash(hashReferenceToken(token));
    if (!row || row.status !== 'sent' || row.expiresAt <= nowIso() || row.personStatus !== 'active') throw notFound('This link does not work any more');
    return row;
  }

  app.get(
    '/:token',
    { config: limit(deps, 30, '1 minute'), schema: { params: referenceTokenParamsSchema, response: { 200: referenceInviteSchema } } },
    async (req) => {
      const row = await openInvite(req.params.token);
      return { personName: row.personName, title: row.title, employer: row.employer, startMonth: row.startMonth, endMonth: row.endMonth, expiresAt: row.expiresAt };
    },
  );

  app.post(
    '/:token',
    { config: limit(deps, 10, '1 minute'), schema: { params: referenceTokenParamsSchema, body: answerReferenceBodySchema, response: { 200: okSchema } } },
    async (req) => {
      const row = await openInvite(req.params.token);
      const b = req.body;
      const confirm = b.answer === 'confirm';
      const now = nowIso();
      await db.transaction(async (tx) => {
        // Only the first answer counts: a second tap finds the request already answered.
        if (!(await tx.checks.references.answer(row.id, { status: confirm ? 'confirmed' : 'declined', relation: confirm ? b.relation ?? null : null, answeredAt: now }, now))) throw notFound('This link does not work any more');
        if (confirm) await tx.profile.work.setConfirmed(row.workId, now);
        await notify(tx.notifications, { userId: row.userId, type: 'reference_answer', target: { type: 'reference', id: row.id }, data: { status: confirm ? 'confirmed' : 'declined', company: row.employer, name: row.refereeName } });
      });
      return { ok: true as const };
    },
  );
};
