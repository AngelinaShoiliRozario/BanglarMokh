import {
  countersSchema,
  feedQuerySchema,
  idParamsSchema,
  meSchema,
  okSchema,
  pageOf,
  pageQuerySchema,
  postSchema,
  updateMeBodySchema,
  userBriefSchema,
  userProfileSchema,
  userSearchQuerySchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { UserPatch } from '../../db/sql/repos/users.js';
import { forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { toPage } from '../../lib/pagination.js';
import { limit } from '../../plugins/security.js';
import { likeSafe, normalizeName } from '../../lib/text.js';
import { nowIso } from '../../lib/time.js';
import { createPostsService } from '../posts/service.js';
import { assertCleanText, assertNotImpersonating } from '../marketplace/guards.js';
import { assertOwnedMedia, blockUser, brief } from '../shared.js';
import { buildMe, buildProfile } from './mappers.js';

/** Which news belongs to which tab (for the red dots). */
const JOB_NOTICES = ['job_application', 'application_status', 'job_question', 'job_answer'] as const;
const SERVICE_NOTICES = ['service_booking', 'booking_update'] as const;

/** Names that could make someone look like staff are not allowed (scam protection). */
const RESERVED = /(banglarmokh|moderator|admin(istrator)?|support|official|verified)/i;

/** Keeps the first of each repeated item. "Cooking" and "cooking" are one skill. */
function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
const uniqueText = (items: string[]): string[] => uniqueBy(items, (s) => s.toLowerCase());

export const userRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const posts = createPostsService(deps);
  app.addHook('onRequest', app.authenticate);

  /* ----- my account ----- */

  app.get('/me', { schema: { response: { 200: meSchema } } }, async (req) => {
    const me = await db.users.byId(req.userId);
    return buildMe(db, me!, deps.config.features);
  });

  app.patch('/me', { schema: { body: updateMeBodySchema, response: { 200: meSchema } } }, async (req) => {
    const b = req.body;
    if (b.name !== undefined && RESERVED.test(b.name)) throw unprocessable('reserved_name', 'Please choose another name');
    // The work card is read by employers: no bank, card or passport numbers, and no words that pretend to be a trust badge.
    assertCleanText(b.trade, b.bio, ...(b.skills ?? []), ...(b.languages ?? []).map((l) => l.name));
    assertNotImpersonating(b.trade, ...(b.skills ?? []), ...(b.languages ?? []).map((l) => l.name));
    await assertOwnedMedia(deps, req.userId, [
      { url: b.avatarUrl, as: 'image' },
      { url: b.coverUrl, as: 'image' },
    ]);
    const patch: UserPatch = {};
    if (b.name !== undefined) patch.name = b.name;
    if (b.nameBn !== undefined) patch.nameBn = b.nameBn || null;
    if (b.bio !== undefined) patch.bio = b.bio;
    if (b.city !== undefined) patch.city = b.city;
    if (b.district !== undefined) patch.district = b.district;
    if (b.area !== undefined) patch.area = b.area || null;
    if (b.speaks !== undefined) patch.speaks = b.speaks || null;
    if (b.avatarUrl !== undefined) patch.avatarUrl = b.avatarUrl;
    if (b.coverUrl !== undefined) patch.coverUrl = b.coverUrl;
    if (b.uiLang !== undefined) patch.uiLang = b.uiLang;
    if (b.mentionAlerts !== undefined) patch.mentionAlerts = b.mentionAlerts;
    if (b.trade !== undefined) patch.trade = b.trade || null;
    if (b.skills !== undefined) patch.skills = JSON.stringify(uniqueText(b.skills));
    if (b.languages !== undefined) patch.languages = JSON.stringify(uniqueBy(b.languages, (l) => l.name.toLowerCase()));
    if (b.openToWork !== undefined) {
      patch.openToWork = b.openToWork.on ? 1 : 0;
      patch.openFrom = b.openToWork.on ? b.openToWork.from : null;
      patch.openAudience = b.openToWork.audience;
    }
    if (b.workVisibility !== undefined) patch.workVisibility = b.workVisibility;
    await db.users.update(req.userId, patch, nowIso());
    return buildMe(db, (await db.users.byId(req.userId))!, deps.config.features);
  });

  /** Delete my account (GDPR right to erasure): content hidden, profile wiped, files removed, logged out everywhere. */
  app.delete('/me', { config: limit(deps, 3, '1 hour'), schema: { response: { 200: okSchema } } }, async (req, reply) => {
    const now = nowIso();
    const files = await db.uploads.urlsOf(req.userId);
    const privateIds = (await db.privateFiles.allOf(req.userId)).map((f) => f.id);
    await db.transaction(async (tx) => {
      await tx.marketplace.eraseUser(req.userId); // CV, company, jobs, services, bookings, applications
      await tx.papers.eraseUser(req.userId); // papers, requests for them, shares and looks
      await tx.verification.eraseUser(req.userId); // ID and Work-ready checks
      await tx.checks.references.eraseUser(req.userId); // reference requests
      await tx.privateFiles.eraseOwner(req.userId); // the records with the keys of the locked photos
      await tx.profile.eraseUser(req.userId); // work history, training, CV links, QR code
      await tx.mentions.eraseUser(req.userId); // mentions OF this person and mentions written BY this person
      await tx.users.eraseContent(req.userId, now);
      await tx.users.anonymize(req.userId, now);
      await tx.auth.sessions.revokeAllForUser(req.userId, now);
      await tx.uploads.removeAllOf(req.userId);
    });
    await Promise.all(files.map((f) => deps.storage.remove(f).catch(() => undefined)));
    await Promise.all(privateIds.map((id) => deps.vault.remove(id).catch(() => undefined)));
    reply.clearCookie('bm_rt', { path: '/v1/auth' });
    return { ok: true as const };
  });

  app.get('/me/counters', { schema: { response: { 200: countersSchema } } }, async (req) => {
    const [notifications, chats, friendRequests, jobs, services] = await Promise.all([
      db.notifications.unreadCount(req.userId),
      db.chats.unreadConversationCount(req.userId),
      db.friends.requests.pendingCount(req.userId),
      db.notifications.unreadCountOfTypes(req.userId, [...JOB_NOTICES]), // red dot on the Jobs tab
      db.notifications.unreadCountOfTypes(req.userId, [...SERVICE_NOTICES]), // red dot on the Services tab
    ]);
    return { notifications, chats, friendRequests, jobs, services };
  });

  app.get('/me/blocks', { schema: { response: { 200: z.object({ items: z.array(userBriefSchema) }) } } }, async (req) => {
    const ids = await db.blocks.listBlocked(req.userId);
    const rows = await db.users.byIds(ids);
    return { items: rows.map(brief) };
  });

  /* ----- other people ----- */

  app.get(
    '/users/search',
    { config: limit(deps, 60, '1 minute'), schema: { querystring: userSearchQuerySchema, response: { 200: z.object({ items: z.array(userBriefSchema) }) } } },
    async (req) => {
      const prefix = likeSafe(normalizeName(req.query.q));
      if (prefix.length < 2) return { items: [] }; // "%%" or "__" must not match everybody
      const hidden = await db.blocks.hiddenIds(req.userId);
      const rows = await db.users.searchByNamePrefix(prefix, 20, [req.userId, ...hidden]);
      return { items: rows.map(brief) };
    },
  );

  /** Load a person the viewer is allowed to see. A person who blocked the viewer looks like "not found". */
  async function visibleUser(viewerId: string, id: string) {
    const u = await db.users.byId(id);
    if (!u || u.status !== 'active') throw notFound('Person not found');
    if (id !== viewerId && (await db.blocks.between(viewerId, id)) && !(await db.blocks.blockedBy(viewerId, id))) throw notFound('Person not found');
    return u;
  }

  app.get('/users/:id', { schema: { params: idParamsSchema, response: { 200: userProfileSchema } } }, async (req) => {
    const u = await visibleUser(req.userId, req.params.id);
    return buildProfile(db, u, req.userId, deps.config.features);
  });

  app.get(
    '/users/:id/posts',
    { schema: { params: idParamsSchema, querystring: feedQuerySchema, response: { 200: pageOf(postSchema) } } },
    async (req) => {
      await visibleUser(req.userId, req.params.id);
      const rows = await db.posts.byAuthor(req.params.id, req.userId, { cursor: req.query.cursor, limit: req.query.limit });
      const page = toPage(rows, req.query.limit);
      return { items: await posts.hydrate(page.items, req.userId), nextCursor: page.nextCursor };
    },
  );

  app.get(
    '/users/:id/photos',
    { schema: { params: idParamsSchema, querystring: pageQuerySchema, response: { 200: pageOf(postSchema) } } },
    async (req) => {
      await visibleUser(req.userId, req.params.id);
      const rows = await db.posts.byAuthor(req.params.id, req.userId, { cursor: req.query.cursor, limit: req.query.limit, mediaOnly: true });
      const page = toPage(rows, req.query.limit);
      return { items: await posts.hydrate(page.items, req.userId), nextCursor: page.nextCursor };
    },
  );

  app.post('/users/:id/block', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    if (req.params.id === req.userId) throw forbidden('You cannot block yourself');
    const u = await db.users.byId(req.params.id);
    if (!u) throw notFound('Person not found');
    await blockUser(db, req.userId, req.params.id);
    return { ok: true as const };
  });

  app.delete('/users/:id/block', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await db.blocks.remove(req.userId, req.params.id);
    return { ok: true as const };
  });

  app.post('/users/:id/follow', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    if (req.params.id === req.userId) throw forbidden('You cannot follow yourself');
    await visibleUser(req.userId, req.params.id);
    await db.reactions.add(req.userId, 'follow', req.params.id, nowIso());
    return { ok: true as const };
  });

  app.delete('/users/:id/follow', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await db.reactions.remove(req.userId, 'follow', req.params.id);
    return { ok: true as const };
  });
};
