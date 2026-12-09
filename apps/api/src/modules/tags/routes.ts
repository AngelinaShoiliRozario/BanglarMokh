import { tagLookupQuerySchema, tagPageSchema, tagSuggestQuerySchema, tagSuggestionsSchema, trendingTagsSchema } from '@banglarmokh/contracts';
import { checkTag, defaultTagSuggestions, normalizeTag } from '@banglarmokh/contracts/tags';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { limit } from '../../plugins/security.js';
import { lookupTag } from './lookup.js';

/** Trending looks at this many days, and a tag needs at least this many DIFFERENT people to be trending. */
export const TRENDING_DAYS = 30;
export const TRENDING_MIN_PEOPLE = 2;

/**
 * Tags: what to offer while someone types, what is trending, and the page of one tag.
 * Every number here counts PUBLIC posts only, so a number never tells you anything about a friends-only or group post.
 */
export const tagRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, config } = deps;
  app.addHook('onRequest', app.authenticate);

  /**
   * The tags to offer under the post box while someone types "#ro". Real tags first (most used first), then the starter tags
   * (the things new arrivals ask about first) so the list is never empty on a young app. A hidden tag is never offered.
   */
  app.get(
    '/suggest',
    { config: limit(deps, 120, '1 minute'), schema: { querystring: tagSuggestQuerySchema, response: { 200: tagSuggestionsSchema } } },
    async (req) => {
      const prefix = normalizeTag(req.query.q);
      // Only letters, marks, digits and "_" can start a tag. Anything else (a space, a "%") offers nothing.
      if (prefix !== '' && !/^[\p{L}\p{M}\p{N}_]+$/u.test(prefix)) return { items: [] };
      const used = await db.tags.suggest(prefix, 8);
      const items = used.map((t) => ({ name: t.name, label: t.label, posts: t.posts }));
      if (items.length < 8) {
        const have = new Set(items.map((t) => t.name));
        const starters = defaultTagSuggestions.filter((n) => n.startsWith(prefix) && !have.has(n) && checkTag(n, config.tagBlocklist).ok);
        const hidden = await db.tags.hiddenNames(starters);
        for (const n of starters) {
          if (hidden.has(n) || items.length >= 8) continue;
          items.push({ name: n, label: n, posts: 0 });
        }
      }
      return { items };
    },
  );

  /** Tags that several different people used in the last 30 days. One person who writes #job ten times counts once. */
  app.get(
    '/trending',
    { config: limit(deps, 60, '1 minute'), schema: { response: { 200: trendingTagsSchema } } },
    async () => {
      const since = new Date(Date.now() - TRENDING_DAYS * 24 * 3600_000).toISOString();
      const rows = await db.tags.trending(since, TRENDING_MIN_PEOPLE, 10);
      return { items: rows.map((t) => ({ name: t.name, label: t.label, people: t.people, posts: t.posts })) };
    },
  );

  /** The page of one tag: its name, how many public posts use it, and whether it is hidden. null = nobody has used it yet. */
  app.get(
    '/lookup',
    { config: limit(deps, 60, '1 minute'), schema: { querystring: tagLookupQuerySchema, response: { 200: tagPageSchema } } },
    async (req) => ({ tag: await lookupTag(db, req.query.name) }),
  );
};
