import {
  createPostBodySchema,
  createReplyBodySchema,
  feedQuerySchema,
  idParamsSchema,
  markSolutionBodySchema,
  mentionSuggestionsQuerySchema,
  okSchema,
  pageOf,
  postSchema,
  replySchema,
  userBriefSchema,
} from '@banglarmokh/contracts';
import { normalizeTag } from '@banglarmokh/contracts/tags';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { toPage } from '../../lib/pagination.js';
import { limit } from '../../plugins/security.js';
import { createPostsService } from './service.js';

export const postRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const svc = createPostsService(deps);
  app.addHook('onRequest', app.authenticate);

  /** The community feed: public posts, my friends' posts, my groups' posts, my own posts. */
  app.get('/feed', { schema: { querystring: feedQuerySchema, response: { 200: pageOf(postSchema) } } }, async (req) => {
    const q = req.query;
    // An old link like ?topic=housing becomes the tag with the same word. Both given: the tag wins.
    const tag = q.tag ? normalizeTag(q.tag) : q.topic; // (a word that cannot be a tag was already refused with 400 by the query check)
    const rows = await db.posts.feed(req.userId, { cursor: q.cursor, limit: q.limit, kind: q.kind, tag, media: q.media });
    const page = toPage(rows, q.limit);
    return { items: await svc.hydrate(page.items, req.userId), nextCursor: page.nextCursor };
  });

  app.post(
    '/posts',
    { config: limit(deps, 30, '1 hour'), schema: { body: createPostBodySchema, response: { 201: postSchema } } },
    async (req, reply) => {
      const post = await svc.create(req.userId, req.body);
      return reply.status(201).send(post);
    },
  );

  app.get('/posts/:id', { schema: { params: idParamsSchema, response: { 200: postSchema } } }, async (req) =>
    svc.hydrateOne(await svc.getVisible(req.params.id, req.userId), req.userId),
  );

  app.delete('/posts/:id', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await svc.remove(req.userId, req.params.id);
    return { ok: true as const };
  });

  const likeResult = z.object({ liked: z.boolean(), likeCount: z.number().int() });
  app.post('/posts/:id/like', { schema: { params: idParamsSchema, response: { 200: likeResult } } }, async (req) =>
    svc.toggleLike(req.userId, req.params.id, true),
  );
  app.delete('/posts/:id/like', { schema: { params: idParamsSchema, response: { 200: likeResult } } }, async (req) =>
    svc.toggleLike(req.userId, req.params.id, false),
  );

  const saveResult = z.object({ saved: z.boolean() });
  app.post('/posts/:id/save', { schema: { params: idParamsSchema, response: { 200: saveResult } } }, async (req) =>
    svc.toggleSave(req.userId, req.params.id, true),
  );
  app.delete('/posts/:id/save', { schema: { params: idParamsSchema, response: { 200: saveResult } } }, async (req) =>
    svc.toggleSave(req.userId, req.params.id, false),
  );

  app.post('/posts/:id/view', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await svc.addView(req.userId, req.params.id);
    return { ok: true as const };
  });

  /* ----- answers and comments ----- */

  app.get(
    '/posts/:id/replies',
    { schema: { params: idParamsSchema, response: { 200: z.object({ items: z.array(replySchema) }) } } },
    async (req) => ({ items: await svc.listReplies(req.userId, req.params.id) }),
  );

  app.post(
    '/posts/:id/replies',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: createReplyBodySchema, response: { 201: replySchema } } },
    async (req, reply) => reply.status(201).send(await svc.createReply(req.userId, req.params.id, req.body.text, req.body.parentId, req.body.mentions)),
  );

  /**
   * The list that opens when someone types @ in a comment: at most 8 people, only friends, people in this post and friends of
   * friends (never all users), each with picture, name and city only. It is limited per minute, and a person who cannot see
   * the post gets "not found".
   */
  app.get(
    '/posts/:id/mention-suggestions',
    {
      config: limit(deps, 90, '1 minute'),
      schema: { params: idParamsSchema, querystring: mentionSuggestionsQuerySchema, response: { 200: z.object({ items: z.array(userBriefSchema) }) } },
    },
    async (req) => ({ items: await svc.mentionSuggestions(req.userId, req.params.id, req.query.q) }),
  );

  const helpfulResult = z.object({ helpful: z.boolean(), helpfulCount: z.number().int() });
  app.post('/replies/:id/helpful', { schema: { params: idParamsSchema, response: { 200: helpfulResult } } }, async (req) =>
    svc.toggleHelpful(req.userId, req.params.id, true),
  );
  app.delete('/replies/:id/helpful', { schema: { params: idParamsSchema, response: { 200: helpfulResult } } }, async (req) =>
    svc.toggleHelpful(req.userId, req.params.id, false),
  );

  app.post(
    '/posts/:id/solution',
    { schema: { params: idParamsSchema, body: markSolutionBodySchema, response: { 200: okSchema } } },
    async (req) => {
      await svc.markSolution(req.userId, req.params.id, req.body.replyId);
      return { ok: true as const };
    },
  );
};
