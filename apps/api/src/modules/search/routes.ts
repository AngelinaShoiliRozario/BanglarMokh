import {
  searchGroupsQuerySchema,
  searchGroupsResultSchema,
  searchJobsQuerySchema,
  searchJobsResultSchema,
  searchPeopleQuerySchema,
  searchPeopleResultSchema,
  searchPostsQuerySchema,
  searchPostsResultSchema,
  searchServicesQuerySchema,
  searchServicesResultSchema,
  searchTopQuerySchema,
  searchTopResultSchema,
  searchTotalCap,
  type SearchPostsQuery,
} from '@banglarmokh/contracts';
import { checkTag } from '@banglarmokh/contracts/tags';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { PostSearch } from '../../db/index.js';
import { badRequest } from '../../lib/errors.js';
import { toPage } from '../../lib/pagination.js';
import { foldForSearch, normalizeName, searchWords } from '../../lib/text.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { toGroup } from '../groups/mapper.js';
import { toJob, toService } from '../marketplace/mappers.js';
import { createPostsService } from '../posts/service.js';
import { brief } from '../shared.js';
import { lookupTag } from '../tags/lookup.js';

const HOUR = 3600_000;
/** "Today", "this week", "this month" as the last 24 hours, 7 days and 30 days (no time zone needed). */
const WHEN_HOURS = { today: 24, week: 7 * 24, month: 30 * 24 } as const;
/** How many people and groups one answer lists. */
const PEOPLE_LIMIT = 30;
const GROUPS_LIMIT = 30;
/** A "helpful" cursor looks like "12:0190c3a2-…" (likes, then the id of the last post). */
const HELPFUL_CURSOR = /^(\d{1,9}):([0-9a-f-]{36})$/;
const ID_CURSOR = /^[0-9a-f-]{36}$/;

/**
 * The search page. EVERY answer follows the same rules as the lists it searches:
 *  - posts: the one "who can see this post" rule of the feed (never a private group, a friends-only post of a stranger, or a blocked person)
 *  - people, jobs, services: active people only, and nobody sees someone who blocked them or whom they blocked
 *  - the numbers ("Show 42 posts") are worked out with the SAME conditions as the lists, up to 1000
 * What a person typed is never put into the SQL text, never written to the log, and the signs % _ \ are matched as plain letters.
 * Every route is limited to 60 requests a minute per person.
 */
export const searchRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, config } = deps;
  const posts = createPostsService(deps);
  const rate = limit(deps, 60, '1 minute');
  app.addHook('onRequest', app.authenticate);

  /**
   * What the words of a post search mean. A first word like "#room" is a TAG search (only posts with that tag).
   * The other words are searched in the text of the post, and also as tags ("room" finds a post tagged #room even if the word is not in its text).
   * `none` = nothing can match, so the answer is empty (a search of only "a" or "%" must never find everything).
   */
  function readPostQuery(q: string): { tag: string | null; words: PostSearch['words']; none: boolean } {
    const text = q.normalize('NFC').trim();
    let tag: string | null = null;
    let rest = text;
    if (text.startsWith('#')) {
      const first = text.split(/\s+/)[0]!;
      const found = checkTag(first, config.tagBlocklist);
      if (found.ok) {
        tag = found.name;
        rest = text.slice(first.length);
      } else if (found.reason === 'blocked') {
        return { tag: null, words: [], none: true }; // a word on our blocked list finds nothing, even if old posts still carry it
      }
    }
    const words: PostSearch['words'] = [];
    for (const w of searchWords(rest)) {
      const like = foldForSearch(w);
      if (like === '') continue;
      const asTag = checkTag(w, config.tagBlocklist);
      words.push({ like, tag: asTag.ok ? asTag.name : null });
    }
    return { tag, words, none: tag === null && words.length === 0 };
  }

  function postSearchOf(query: Pick<SearchPostsQuery, 'city' | 'type' | 'when' | 'sort'>, read: ReturnType<typeof readPostQuery>): PostSearch {
    return {
      words: read.words,
      tag: read.tag ?? undefined,
      city: query.city,
      type: query.type,
      since: query.when === 'any' ? undefined : new Date(Date.now() - WHEN_HOURS[query.when] * HOUR).toISOString(),
      sort: query.sort,
    };
  }

  const emptyPosts = { items: [], nextCursor: null, total: 0, tag: null };

  /* ----- posts ----- */

  app.get(
    '/posts',
    { config: rate, schema: { querystring: searchPostsQuerySchema, response: { 200: searchPostsResultSchema } } },
    async (req) => {
      const query = req.query;
      const read = readPostQuery(query.q);
      if (read.none) return emptyPosts;

      const search = postSearchOf(query, read);
      if (query.cursor) {
        if (query.sort === 'helpful') {
          const m = HELPFUL_CURSOR.exec(query.cursor);
          if (!m) throw badRequest('bad_cursor', 'This page link is not valid');
          search.after = { id: m[2]!, likes: Number(m[1]) };
        } else {
          if (!ID_CURSOR.test(query.cursor)) throw badRequest('bad_cursor', 'This page link is not valid');
          search.after = { id: query.cursor };
        }
      }

      const [rows, total, tag] = await Promise.all([
        db.posts.search(req.userId, search, query.limit),
        db.posts.searchCount(req.userId, search, searchTotalCap),
        read.tag ? lookupTag(db, read.tag) : Promise.resolve(null),
      ]);
      const page = toPage(rows, query.limit);
      const last = page.items[page.items.length - 1];
      const nextCursor = page.nextCursor && last ? (query.sort === 'helpful' ? `${last.likeCount}:${last.id}` : last.id) : null;
      return { items: await posts.hydrate(page.items, req.userId), nextCursor, total, tag };
    },
  );

  /* ----- people ----- */

  async function findPeople(viewerId: string, q: string, city: string | undefined, max: number) {
    const words = searchWords(q);
    if (words.length === 0) return { items: [], total: 0 };
    const filter = {
      words: words.map((w) => ({ folded: normalizeName(w), raw: w.toLowerCase() })).filter((w) => w.folded !== ''),
      city,
      excludeIds: [viewerId, ...(await db.blocks.hiddenIds(viewerId))],
    };
    if (filter.words.length === 0) return { items: [], total: 0 };
    const [rows, total] = await Promise.all([db.users.search(filter, max), db.users.searchCount(filter, searchTotalCap)]);
    return { items: rows.map(brief), total };
  }

  app.get(
    '/people',
    { config: rate, schema: { querystring: searchPeopleQuerySchema, response: { 200: searchPeopleResultSchema } } },
    async (req) => findPeople(req.userId, req.query.q, req.query.city, PEOPLE_LIMIT),
  );

  /* ----- groups ----- */

  async function findGroups(viewerId: string, q: string, max: number) {
    const words = searchWords(q).map((w) => w.toLowerCase());
    if (words.length === 0) return { items: [], total: 0 };
    const [rows, total] = await Promise.all([db.groups.list(viewerId, { filter: 'all', words, limit: max }), db.groups.count(words, searchTotalCap)]);
    return { items: rows.map(toGroup), total };
  }

  app.get(
    '/groups',
    { config: rate, schema: { querystring: searchGroupsQuerySchema, response: { 200: searchGroupsResultSchema } } },
    async (req) => findGroups(req.userId, req.query.q, GROUPS_LIMIT),
  );

  /* ----- jobs ----- */

  app.get(
    '/jobs',
    { config: rate, schema: { querystring: searchJobsQuerySchema, response: { 200: searchJobsResultSchema } } },
    async (req) => {
      const { q, cursor, limit: size, city, category, housing, payMin } = req.query;
      const words = searchWords(q).map((w) => w.toLowerCase());
      if (words.length === 0) return { items: [], nextCursor: null, total: 0 };
      const filter = { words, city, category, housing: housing === 'true', payMin };
      const [rows, total] = await Promise.all([db.jobs.list(req.userId, { ...filter, cursor, limit: size }), db.jobs.count(req.userId, filter, searchTotalCap)]);
      const page = toPage(rows, size);
      // Same as the Jobs list: "views" = how many different people had the job in their list. The employer's own visits do not count.
      await db.jobs.recordViews(req.userId, page.items.filter((j) => j.ownerId !== req.userId).map((j) => j.id), nowIso());
      return { items: page.items.map((j) => toJob(j, req.userId)), nextCursor: page.nextCursor, total };
    },
  );

  /* ----- services ----- */

  app.get(
    '/services',
    { config: rate, schema: { querystring: searchServicesQuerySchema, response: { 200: searchServicesResultSchema } } },
    async (req) => {
      const { q, cursor, limit: size, city, category } = req.query;
      const words = searchWords(q).map((w) => w.toLowerCase());
      if (words.length === 0) return { items: [], nextCursor: null, total: 0 };
      const filter = { words, city, category };
      const [rows, total] = await Promise.all([db.services.list(req.userId, { ...filter, cursor, limit: size }), db.services.count(req.userId, filter, searchTotalCap)]);
      const page = toPage(rows, size);
      return { items: page.items.map((r) => toService(r, req.userId)), nextCursor: page.nextCursor, total };
    },
  );

  /* ----- top: a few of each kind ----- */

  app.get(
    '/top',
    { config: rate, schema: { querystring: searchTopQuerySchema, response: { 200: searchTopResultSchema } } },
    async (req) => {
      const me = req.userId;
      const read = readPostQuery(req.query.q);
      if (read.none) return { tag: null, posts: [], people: [], groups: [], jobs: [], services: [] };
      const postSearch = postSearchOf({ type: 'all', when: 'any', sort: 'newest' }, read);
      const tag = read.tag ? await lookupTag(db, read.tag) : null;
      const postRows = await db.posts.search(me, postSearch, 5);
      const topPosts = await posts.hydrate(postRows.slice(0, 5), me);
      // "#room" asks for one tag: only its posts are shown. A plain word looks everywhere.
      if (read.tag) return { tag, posts: topPosts, people: [], groups: [], jobs: [], services: [] };

      const words = searchWords(req.query.q).map((w) => w.toLowerCase());
      const [people, groups, jobRows, serviceRows] = await Promise.all([
        findPeople(me, req.query.q, undefined, 5),
        findGroups(me, req.query.q, 3),
        db.jobs.list(me, { words, limit: 3 }),
        db.services.list(me, { words, limit: 3 }),
      ]);
      return {
        tag,
        posts: topPosts,
        people: people.items,
        groups: groups.items,
        jobs: jobRows.slice(0, 3).map((j) => toJob(j, me)),
        services: serviceRows.slice(0, 3).map((r) => toService(r, me)),
      };
    },
  );
};
