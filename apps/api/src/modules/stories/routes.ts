import {
  createStoryBodySchema,
  idParamsSchema,
  okSchema,
  storyRailItemSchema,
  storySchema,
  type Story,
  type StoryRailItem,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { StoryRow } from '../../db/index.js';
import { forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { containsSensitiveNumber } from '../../lib/sensitive.js';
import { addSeconds, nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { assertOwnedMedia, brief } from '../shared.js';

const DAY_SEC = 24 * 3600;

export const storyRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  app.addHook('onRequest', app.authenticate);

  const author = (r: StoryRow) => brief({ id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatarUrl, city: r.authorCity });

  async function toDtos(rows: StoryRow[], viewerId: string): Promise<Story[]> {
    const ids = rows.map((r) => r.id);
    const [seen, liked] = await Promise.all([db.reactions.among(viewerId, 'story_view', ids), db.reactions.among(viewerId, 'story_like', ids)]);
    return rows.map((r) => ({
      id: r.id,
      author: author(r),
      mediaUrl: r.mediaUrl,
      bgColor: (r.bgColor as Story['bgColor']) ?? null,
      caption: r.caption,
      link: r.linkUrl ? { url: r.linkUrl, title: r.linkTitle ?? '' } : null,
      audience: r.audience as Story['audience'],
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      viewer: { seen: seen.has(r.id) || r.authorId === viewerId, liked: liked.has(r.id) },
    }));
  }

  /** The row of circles on top of the home screen: one per person, people you have not watched first. */
  app.get('/', { schema: { response: { 200: z.object({ items: z.array(storyRailItemSchema) }) } } }, async (req) => {
    const rows = await db.stories.rail(req.userId, nowIso());
    const seen = await db.reactions.among(req.userId, 'story_view', rows.map((r) => r.id));
    const byAuthor = new Map<string, StoryRailItem>();
    for (const r of rows) {
      const unseen = r.authorId !== req.userId && !seen.has(r.id);
      const cur = byAuthor.get(r.authorId);
      const preview = { mediaUrl: r.mediaUrl, bgColor: (r.bgColor as Story['bgColor']) ?? null, caption: r.caption };
      if (!cur) byAuthor.set(r.authorId, { author: author(r), count: 1, hasUnseen: unseen, latestAt: r.createdAt, preview });
      else {
        cur.count += 1;
        cur.hasUnseen = cur.hasUnseen || unseen;
        if (r.createdAt > cur.latestAt) {
          cur.latestAt = r.createdAt;
          cur.preview = preview;
        }
      }
    }
    const items = [...byAuthor.values()].sort((a, b) => Number(b.hasUnseen) - Number(a.hasUnseen) || b.latestAt.localeCompare(a.latestAt));
    return { items };
  });

  app.post(
    '/',
    { config: limit(deps, 20, '1 hour'), schema: { body: createStoryBodySchema, response: { 201: storySchema } } },
    async (req, reply) => {
      const b = req.body;
      if (b.audience === 'public' && containsSensitiveNumber(b.caption)) {
        throw unprocessable('sensitive_data', 'Please remove bank, card or passport numbers. Never share them in public.');
      }
      await assertOwnedMedia(deps, req.userId, [{ url: b.mediaUrl, as: 'image' }]);
      const id = newId();
      const now = nowIso();
      await db.stories.insert({
        id,
        authorId: req.userId,
        mediaUrl: b.mediaUrl ?? null,
        bgColor: b.mediaUrl ? null : (b.bgColor ?? null),
        caption: b.caption,
        linkUrl: b.link?.url ?? null,
        linkTitle: b.link ? b.link.title || new URL(b.link.url).hostname : null,
        audience: b.audience,
        createdAt: now,
        expiresAt: addSeconds(now, DAY_SEC),
        deletedAt: null,
      });
      const row = await db.stories.byIdVisible(id, req.userId, now);
      return reply.status(201).send((await toDtos([row!], req.userId))[0]!);
    },
  );

  /** All active stories of one person, in watching order. */
  app.get(
    '/by/:id',
    { schema: { params: idParamsSchema, response: { 200: z.object({ items: z.array(storySchema) }) } } },
    async (req) => {
      const rows = await db.stories.byAuthor(req.params.id, req.userId, nowIso());
      return { items: await toDtos(rows, req.userId) };
    },
  );

  app.post('/:id/view', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const s = await db.stories.byIdVisible(req.params.id, req.userId, nowIso());
    if (!s) throw notFound('Story not found');
    if (s.authorId !== req.userId) await db.reactions.add(req.userId, 'story_view', s.id, nowIso());
    return { ok: true as const };
  });

  app.post('/:id/like', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const s = await db.stories.byIdVisible(req.params.id, req.userId, nowIso());
    if (!s) throw notFound('Story not found');
    await db.reactions.add(req.userId, 'story_like', s.id, nowIso());
    return { ok: true as const };
  });

  app.delete('/:id/like', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    await db.reactions.remove(req.userId, 'story_like', req.params.id);
    return { ok: true as const };
  });

  app.delete('/:id', { schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const s = await db.stories.byIdVisible(req.params.id, req.userId, nowIso());
    if (!s) throw notFound('Story not found');
    if (s.authorId !== req.userId) throw forbidden();
    await db.stories.softDelete(s.id, nowIso());
    return { ok: true as const };
  });
};
