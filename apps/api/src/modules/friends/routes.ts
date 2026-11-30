import {
  createFriendRequestBodySchema,
  friendRequestSchema,
  friendSchema,
  idParamsSchema,
  idSchema,
  okSchema,
  suggestionSchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Database } from '../../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { notify } from '../notifications/service.js';
import { brief, isOnline } from '../shared.js';

export const friendRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  app.addHook('onRequest', app.authenticate);

  /** Make two people friends and tell the one who asked. Only works while the request is still waiting. */
  async function acceptRequest(database: Database, requestId: string, requesterId: string, accepterId: string): Promise<boolean> {
    const now = nowIso();
    return database.transaction(async (tx) => {
      if (!(await tx.friends.requests.resolve(requestId, 'accepted', now))) return false;
      await tx.friends.createFriendship(requesterId, accepterId, now);
      await notify(tx.notifications, {
        userId: requesterId,
        type: 'friend_accepted',
        actorId: accepterId,
        target: { type: 'user', id: accepterId },
      });
      return true;
    });
  }

  app.get('/', { schema: { response: { 200: z.object({ items: z.array(friendSchema), total: z.number().int() }) } } }, async (req) => {
    const [rows, total] = await Promise.all([db.friends.list(req.userId, 300), db.friends.count(req.userId)]);
    return {
      items: rows.map((r) => ({ user: brief(r), online: isOnline(r.lastSeenAt), lastActiveAt: r.lastSeenAt })),
      total,
    };
  });

  app.get('/requests', { schema: { response: { 200: z.object({ items: z.array(friendRequestSchema) }) } } }, async (req) => {
    const me = await db.users.byId(req.userId);
    const rows = await db.friends.requests.incoming(req.userId, 100);
    const mutual = await db.friends.mutualCounts(req.userId, rows.map((r) => r.fromId));
    return {
      items: rows.map((r) => ({
        id: r.requestId,
        user: brief({ id: r.fromId, name: r.name, avatarUrl: r.avatarUrl, city: r.city }),
        // We only tell you a stranger's home district when it is the same as yours.
        district: me?.district && r.district === me.district ? r.district : null,
        mutualCount: mutual.get(r.fromId) ?? 0,
        createdAt: r.createdAt,
      })),
    };
  });

  app.get('/suggestions', { schema: { response: { 200: z.object({ items: z.array(suggestionSchema) }) } } }, async (req) => {
    const me = await db.users.byId(req.userId);
    const rows = await db.friends.suggestions(req.userId, { district: me?.district ?? null, city: me?.city ?? null, limit: 30 });
    const ids = rows.map((r) => r.id);
    const [mutual, outgoing] = await Promise.all([db.friends.mutualCounts(req.userId, ids), db.friends.requests.outgoing(req.userId, ids)]);
    return {
      items: rows
        .map((r) => ({
          user: brief(r),
          district: me?.district && r.district === me.district ? r.district : null,
          mutualCount: mutual.get(r.id) ?? 0,
          requested: outgoing.has(r.id),
          requestId: outgoing.get(r.id) ?? null,
        }))
        // Same home district first, then the most mutual friends.
        .sort((a, b) => Number(!!b.district) - Number(!!a.district) || b.mutualCount - a.mutualCount),
    };
  });

  app.post(
    '/requests',
    {
      config: limit(deps, 30, '1 hour'),
      schema: {
        body: createFriendRequestBodySchema,
        response: { 200: z.object({ status: z.enum(['requested', 'friends']), requestId: idSchema.nullable() }) },
      },
    },
    async (req) => {
      const me = req.userId;
      const targetId = req.body.userId;
      if (targetId === me) throw badRequest('self_request', 'You cannot add yourself');
      const target = await db.users.byId(targetId);
      if (!target || target.status !== 'active' || (await db.blocks.between(me, targetId))) throw notFound('Person not found');
      if (await db.friends.areFriends(me, targetId)) throw conflict('already_friends', 'You are already friends');

      const pending = await db.friends.requests.pendingBetween(me, targetId);
      if (pending) {
        if (pending.fromId === me) return { status: 'requested' as const, requestId: pending.id };
        // They already asked you, so asking back simply makes you friends.
        await acceptRequest(db, pending.id, pending.fromId, me);
        return { status: 'friends' as const, requestId: null };
      }

      const earlier = await db.friends.requests.byPair(me, targetId);
      const requestId = earlier?.id ?? newId();
      const now = nowIso();
      const mutual = (await db.friends.mutualCounts(targetId, [me])).get(me) ?? 0;
      await db.transaction(async (tx) => {
        if (earlier) await tx.friends.requests.reopen(requestId, now);
        else await tx.friends.requests.insert({ id: requestId, fromId: me, toId: targetId, createdAt: now });
        await notify(tx.notifications, {
          userId: targetId,
          type: 'friend_request',
          actorId: me,
          target: { type: 'user', id: me },
          data: { mutual },
        });
      });
      return { status: 'requested' as const, requestId };
    },
  );

  app.post('/requests/:id/accept', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const r = await db.friends.requests.byId(req.params.id);
    if (!r || r.toId !== req.userId) throw notFound('Request not found');
    if (r.status !== 'pending') throw conflict('not_pending', 'This request was already answered');
    if (await db.blocks.between(r.fromId, r.toId)) throw forbidden('You cannot accept this request');
    if (!(await acceptRequest(db, r.id, r.fromId, req.userId))) throw conflict('not_pending', 'This request was already answered');
    return { ok: true as const };
  });

  app.post('/requests/:id/decline', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const r = await db.friends.requests.byId(req.params.id);
    if (!r || r.toId !== req.userId) throw notFound('Request not found');
    await db.friends.requests.resolve(r.id, 'declined', nowIso());
    return { ok: true as const };
  });

  /** Take back a request you sent. */
  app.delete('/requests/:id', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const r = await db.friends.requests.byId(req.params.id);
    if (!r || r.fromId !== req.userId) throw notFound('Request not found');
    await db.friends.requests.resolve(r.id, 'canceled', nowIso());
    return { ok: true as const };
  });

  app.delete('/:id', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await db.friends.removeFriendship(req.userId, req.params.id);
    return { ok: true as const };
  });
};
