import {
  feedQuerySchema,
  groupSchema,
  groupsQuerySchema,
  idParamsSchema,
  okSchema,
  pageOf,
  postSchema,
  type Group,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { GroupRow } from '../../db/index.js';
import { notFound } from '../../lib/errors.js';
import { toPage } from '../../lib/pagination.js';
import { nowIso } from '../../lib/time.js';
import { createPostsService } from '../posts/service.js';

const toDto = (g: GroupRow): Group => ({
  id: g.id,
  slug: g.slug,
  name: g.name,
  kind: g.kind as Group['kind'],
  about: g.about,
  mark: g.mark,
  tone: g.tone,
  memberCount: g.memberCount,
  joined: g.joined,
});

export const groupRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const posts = createPostsService(deps);
  app.addHook('onRequest', app.authenticate);

  app.get('/', { schema: { querystring: groupsQuerySchema, response: { 200: z.object({ items: z.array(groupSchema) }) } } }, async (req) => {
    const rows = await db.groups.list(req.userId, { filter: req.query.filter, q: req.query.q });
    return { items: rows.map(toDto) };
  });

  app.get('/:id', { schema: { params: idParamsSchema, response: { 200: groupSchema } } }, async (req) => {
    const g = await db.groups.byId(req.params.id, req.userId);
    if (!g) throw notFound('Group not found');
    return toDto(g);
  });

  app.post('/:id/join', { schema: { params: idParamsSchema, response: { 200: groupSchema } } }, async (req) => {
    if (!(await db.groups.byId(req.params.id, req.userId))) throw notFound('Group not found');
    await db.transaction((tx) => tx.groups.join(req.params.id, req.userId, nowIso()));
    return toDto((await db.groups.byId(req.params.id, req.userId))!);
  });

  app.delete('/:id/join', { schema: { params: idParamsSchema, response: { 200: groupSchema } } }, async (req) => {
    if (!(await db.groups.byId(req.params.id, req.userId))) throw notFound('Group not found');
    await db.transaction((tx) => tx.groups.leave(req.params.id, req.userId));
    return toDto((await db.groups.byId(req.params.id, req.userId))!);
  });

  /** Posts of a group. People who are not members see nothing, because group posts are visible to members only. */
  app.get(
    '/:id/posts',
    { schema: { params: idParamsSchema, querystring: feedQuerySchema, response: { 200: pageOf(postSchema) } } },
    async (req) => {
      if (!(await db.groups.byId(req.params.id, req.userId))) throw notFound('Group not found');
      const rows = await db.posts.byGroup(req.params.id, req.userId, { cursor: req.query.cursor, limit: req.query.limit });
      const page = toPage(rows, req.query.limit);
      return { items: await posts.hydrate(page.items, req.userId), nextCursor: page.nextCursor };
    },
  );
};
