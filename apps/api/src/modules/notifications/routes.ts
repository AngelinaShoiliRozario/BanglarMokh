import { idParamsSchema, notificationSchema, okSchema, pageOf, pageQuerySchema } from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { nowIso } from '../../lib/time.js';
import { toPage } from '../../lib/pagination.js';
import { toNotificationDto } from './service.js';

export const notificationRoutes: FastifyPluginAsyncZod = async (app) => {
  const { db } = app.deps;
  app.addHook('onRequest', app.authenticate);

  app.get('/', { schema: { querystring: pageQuerySchema, response: { 200: pageOf(notificationSchema) } } }, async (req) => {
    const rows = await db.notifications.list(req.userId, { cursor: req.query.cursor, limit: req.query.limit });
    const page = toPage(rows, req.query.limit);
    return { items: page.items.map(toNotificationDto), nextCursor: page.nextCursor };
  });

  app.post('/read-all', { schema: { response: { 200: okSchema } } }, async (req) => {
    await db.notifications.markAllRead(req.userId, nowIso());
    return { ok: true as const };
  });

  app.post('/:id/read', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await db.notifications.markRead(req.params.id, req.userId, nowIso());
    return { ok: true as const };
  });
};
