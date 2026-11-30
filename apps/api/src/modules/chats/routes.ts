import {
  addMembersBodySchema,
  chatDetailSchema,
  chatsQuerySchema,
  conversationSchema,
  createDirectBodySchema,
  createGroupBodySchema,
  idParamsSchema,
  idSchema,
  markReadBodySchema,
  messageSchema,
  messagesQuerySchema,
  muteBodySchema,
  okSchema,
  sendMessageBodySchema,
  updateChatBodySchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { limit } from '../../plugins/security.js';
import { createChatsService } from './service.js';

export const chatRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const svc = createChatsService(deps);
  app.addHook('onRequest', app.authenticate);

  app.get('/', { schema: { querystring: chatsQuerySchema, response: { 200: z.object({ items: z.array(conversationSchema) }) } } }, async (req) => ({
    items: await svc.list(req.userId, req.query.filter, req.query.q),
  }));

  app.post('/direct', { config: limit(deps, 60, '1 hour'), schema: { body: createDirectBodySchema, response: { 200: conversationSchema } } }, async (req) =>
    svc.openDirect(req.userId, req.body.userId),
  );

  app.post('/group', { config: limit(deps, 20, '1 hour'), schema: { body: createGroupBodySchema, response: { 201: conversationSchema } } }, async (req, reply) =>
    reply.status(201).send(await svc.createGroup(req.userId, req.body)),
  );

  app.get('/:id', { schema: { params: idParamsSchema, response: { 200: chatDetailSchema } } }, async (req) => svc.detail(req.userId, req.params.id));

  app.patch('/:id', { schema: { params: idParamsSchema, body: updateChatBodySchema, response: { 200: chatDetailSchema } } }, async (req) =>
    svc.update(req.userId, req.params.id, req.body),
  );

  app.post('/:id/members', { schema: { params: idParamsSchema, body: addMembersBodySchema, response: { 200: chatDetailSchema } } }, async (req) =>
    svc.addMembers(req.userId, req.params.id, req.body.userIds),
  );

  app.delete(
    '/:id/members/:userId',
    { schema: { params: z.object({ id: idSchema, userId: idSchema }), response: { 200: okSchema } } },
    async (req) => {
      await svc.removeMember(req.userId, req.params.id, req.params.userId);
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/admins/:userId',
    { schema: { params: z.object({ id: idSchema, userId: idSchema }), response: { 200: okSchema } } },
    async (req) => {
      await svc.makeAdmin(req.userId, req.params.id, req.params.userId);
      return { ok: true as const };
    },
  );

  app.put('/:id/mute', { schema: { params: idParamsSchema, body: muteBodySchema, response: { 200: okSchema } } }, async (req) => {
    await svc.setMuted(req.userId, req.params.id, req.body.muted);
    return { ok: true as const };
  });

  app.get(
    '/:id/messages',
    { schema: { params: idParamsSchema, querystring: messagesQuerySchema, response: { 200: z.object({ items: z.array(messageSchema), hasMore: z.boolean() }) } } },
    async (req) => svc.messages(req.userId, req.params.id, req.query),
  );

  app.post(
    '/:id/messages',
    { config: limit(deps, 120, '1 minute'), schema: { params: idParamsSchema, body: sendMessageBodySchema, response: { 201: messageSchema } } },
    async (req, reply) => reply.status(201).send(await svc.send(req.userId, req.params.id, req.body)),
  );

  app.post('/:id/read', { schema: { params: idParamsSchema, body: markReadBodySchema, response: { 200: okSchema } } }, async (req) => {
    await svc.markRead(req.userId, req.params.id, req.body.messageId);
    return { ok: true as const };
  });
};
