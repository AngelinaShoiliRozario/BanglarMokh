import {
  okSchema,
  staffAuditSchema,
  staffDecisionBodySchema,
  staffDetailSchema,
  staffFileParamsSchema,
  staffItemParamsSchema,
  staffLoginBodySchema,
  staffQueueSchema,
  staffRevokeBodySchema,
  staffSessionSchema,
  staffTeamSchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyRequest } from 'fastify';
import { AppError, forbidden, unauthorized } from '../../lib/errors.js';
import { randomToken, sha256Hex } from '../../lib/crypto.js';
import { newId } from '../../lib/ids.js';
import { decoyHash, verifyPassword } from '../../lib/password.js';
import { addSeconds, nowIso } from '../../lib/time.js';
import { verifyTotp } from '../../lib/totp.js';
import { MarkError, markedCopy } from '../../lib/watermark.js';
import { limit } from '../../plugins/security.js';
import { dayOf, plainWords } from './common.js';
import { decideItem, openItem, queueOf, readItemFile, revokeItem, type StaffInfo } from './decisions.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** The person of the team who is logged in on the staff screen (set by the staff login check). */
    staff?: StaffInfo;
  }
}

const SESSION_SEC = 8 * 3600;
const MAX_FAILED = 5;
const LOCK_SEC = 15 * 60;

export const hashStaffToken = (token: string): string => sha256Hex(`staff-session:${token}`);

/**
 * The staff screen of the people who check papers. It has its own login (a long password AND the 6-digit code of an
 * authenticator app), its own session tokens and its own log. A token of this screen does nothing on the normal routes, and a
 * normal login does nothing here. Accounts are made on the server with `npm run staff:create`, never through the web.
 */
export const staffRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, vault } = deps;
  app.decorateRequest('staff', undefined);

  /** Every wrong answer looks the same, so nobody can learn which names exist or which part was wrong. */
  const fail = (): never => {
    throw unauthorized('The name, the password or the code is not right');
  };

  app.post('/login', { config: limit(deps, 10, '15 minutes'), schema: { body: staffLoginBodySchema, response: { 200: staffSessionSchema } } }, async (req) => {
    const b = req.body;
    const now = nowIso();
    const staff = await db.staff.users.byUsername(b.username.toLowerCase());
    if (!staff || staff.disabledAt) {
      await verifyPassword(b.password, await decoyHash()); // takes as long as a real check
      return fail();
    }
    if (staff.lockedUntil && staff.lockedUntil > now) {
      await verifyPassword(b.password, await decoyHash());
      return fail();
    }
    const passwordOk = await verifyPassword(b.password, staff.passwordHash);
    let step: number | null = null;
    try {
      step = verifyTotp(vault.openText('totp', staff.totpSealed, `staff:${staff.id}`), b.code, Date.now());
    } catch {
      step = null;
    }
    // The code counts only once: its step is saved in the same statement that accepts the login.
    if (!passwordOk || step === null || !(await db.staff.users.recordSuccess(staff.id, now, step))) {
      const failed = staff.failedLogins + 1;
      await db.staff.users.recordFailure(staff.id, failed, failed >= MAX_FAILED ? addSeconds(now, LOCK_SEC) : null);
      return fail();
    }
    const token = randomToken(32);
    const expiresAt = addSeconds(now, SESSION_SEC);
    await db.staff.sessions.insert({ id: newId(), staffId: staff.id, tokenHash: hashStaffToken(token), createdAt: now, expiresAt });
    await db.staff.audit.insert({ id: newId(), staffId: staff.id, action: 'login', subjectType: 'staff', subjectId: staff.id, createdAt: now });
    return { token, expiresAt, name: staff.username, role: staff.role as 'checker' | 'admin' };
  });

  const staffOnly = async (req: FastifyRequest): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) throw unauthorized();
    const token = header.slice(7);
    if (token.length < 30 || token.length > 100) throw unauthorized();
    const alive = await db.staff.sessions.alive(hashStaffToken(token), nowIso());
    if (!alive) throw unauthorized('Your session has ended. Please log in again.');
    req.staff = { sessionId: alive.sessionId, staffId: alive.staffId, username: alive.username, role: alive.role as 'checker' | 'admin' };
  };
  const adminOnly = async (req: FastifyRequest): Promise<void> => {
    await staffOnly(req);
    if (req.staff?.role !== 'admin') throw forbidden('Only an admin can do this');
  };
  const me = (req: FastifyRequest): StaffInfo => req.staff!;

  app.post('/logout', { onRequest: staffOnly, schema: { response: { 200: okSchema } } }, async (req) => {
    const s = me(req);
    await db.staff.sessions.remove(s.sessionId);
    await db.staff.audit.insert({ id: newId(), staffId: s.staffId, action: 'logout', subjectType: 'staff', subjectId: s.staffId, createdAt: nowIso() });
    return { ok: true as const };
  });

  app.get('/queue', { onRequest: staffOnly, config: limit(deps, 600, '1 hour'), schema: { response: { 200: staffQueueSchema } } }, async (req) => ({ items: await queueOf(deps, me(req)) }));

  app.get('/items/:kind/:id', { onRequest: staffOnly, config: limit(deps, 600, '1 hour'), schema: { params: staffItemParamsSchema, response: { 200: staffDetailSchema } } }, async (req) =>
    openItem(deps, me(req), req.params.kind, req.params.id),
  );

  /** A photo of the item, with the name of the checker and the day drawn on it. It is never cached and never kept. */
  app.get('/items/:kind/:id/files/:fileId', { onRequest: staffOnly, config: limit(deps, 300, '1 hour'), schema: { params: staffFileParamsSchema } }, async (req, reply) => {
    const s = me(req);
    const { bytes } = await readItemFile(deps, s, req.params.kind, req.params.id, req.params.fileId);
    let image: Buffer;
    try {
      image = await markedCopy(bytes, `${plainWords(s.username, 30)} · ${dayOf(nowIso())}`);
    } catch (error) {
      if (error instanceof MarkError) throw new AppError(503, 'mark_unavailable', 'This photo cannot be shown right now');
      throw error;
    }
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').header('content-disposition', 'inline').send(image);
  });

  app.post('/items/:kind/:id/decision', { onRequest: staffOnly, config: limit(deps, 300, '1 hour'), schema: { params: staffItemParamsSchema, body: staffDecisionBodySchema, response: { 200: okSchema } } }, async (req) => {
    await decideItem(deps, me(req), req.params.kind, req.params.id, req.body);
    return { ok: true as const };
  });

  app.post('/items/:kind/:id/revoke', { onRequest: adminOnly, config: limit(deps, 60, '1 hour'), schema: { params: staffItemParamsSchema, body: staffRevokeBodySchema, response: { 200: okSchema } } }, async (req) => {
    await revokeItem(deps, me(req), req.params.kind, req.params.id, req.body);
    return { ok: true as const };
  });

  /** The log of what the team looked at and decided. */
  app.get('/audit', { onRequest: adminOnly, config: limit(deps, 120, '1 hour'), schema: { response: { 200: staffAuditSchema } } }, async () => {
    const [rows, team] = await Promise.all([db.staff.audit.recent(200), db.staff.users.list()]);
    const name = new Map(team.map((t) => [t.id, t.username]));
    return { items: rows.map((r) => ({ at: r.createdAt, staff: name.get(r.staffId) ?? '?', action: r.action, subjectType: r.subjectType, subjectId: r.subjectId })) };
  });

  /** The list of accounts. It is read every month, so an account that is no longer needed is turned off. */
  app.get('/team', { onRequest: adminOnly, config: limit(deps, 120, '1 hour'), schema: { response: { 200: staffTeamSchema } } }, async () => {
    const team = await db.staff.users.list();
    return { items: team.map((t) => ({ username: t.username, role: t.role as 'checker' | 'admin', disabled: t.disabledAt !== null, lastLoginAt: t.lastLoginAt, createdAt: t.createdAt })) };
  });
};
