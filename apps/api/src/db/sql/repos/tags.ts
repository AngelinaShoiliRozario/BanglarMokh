import { sql, type Kysely } from 'kysely';
import { newId } from '../../../lib/ids.js';
import { likeEscape } from '../like.js';
import type { DB } from '../schema.js';

export interface TagRow {
  id: string;
  name: string;
  label: string;
  hidden: boolean;
}

/** A tag with how many public posts use it. */
export interface TagUsage {
  name: string;
  label: string;
  posts: number;
}

export interface TrendingRow extends TagUsage {
  people: number;
}

/**
 * Only posts that EVERYONE may read are counted in tag numbers (suggestions, trending, the count on a tag page).
 * So a number never tells you anything about a friends-only or group post.
 */
const publicPost = sql`p.status = 'visible' AND p.deleted_at IS NULL AND p.audience = 'public'`;

export function createTagsRepo(db: Kysely<DB>) {
  return {
    /**
     * Make sure each tag exists. Returns them by standard name. A tag that already exists keeps its first label.
     * (Two people who write #Room at the same moment are safe: the second insert is ignored.)
     */
    async ensure(tags: Array<{ name: string; label: string }>, now: string): Promise<Map<string, TagRow>> {
      const out = new Map<string, TagRow>();
      if (tags.length === 0) return out;
      for (const t of tags) {
        await db
          .insertInto('tags')
          .values({ id: newId(), name: t.name, label: t.label, hidden: 0, createdAt: now })
          .onConflict((oc) => oc.column('name').doNothing())
          .execute();
      }
      const rows = await db
        .selectFrom('tags')
        .select(['id', 'name', 'label', 'hidden'])
        .where('name', 'in', tags.map((t) => t.name))
        .execute();
      for (const r of rows) out.set(r.name, { id: r.id, name: r.name, label: r.label, hidden: r.hidden === 1 });
      return out;
    },

    /** Give a new post its tags, in the order the author wrote them. Call it in the same transaction as the post. */
    async attach(postId: string, tagIds: string[], now: string): Promise<void> {
      if (tagIds.length === 0) return;
      await db
        .insertInto('postTags')
        .values(tagIds.map((tagId, position) => ({ postId, tagId, position, createdAt: now })))
        .execute();
    },

    /** The tags of many posts at once. A hidden tag is left out. */
    async forPosts(postIds: string[]): Promise<Map<string, Array<{ name: string; label: string }>>> {
      const out = new Map<string, Array<{ name: string; label: string }>>();
      if (postIds.length === 0) return out;
      const rows = await db
        .selectFrom('postTags as pt')
        .innerJoin('tags as t', 't.id', 'pt.tagId')
        .select(['pt.postId as postId', 't.name as name', 't.label as label'])
        .where('pt.postId', 'in', postIds)
        .where('t.hidden', '=', 0)
        .orderBy('pt.postId')
        .orderBy('pt.position')
        .execute();
      for (const r of rows) {
        const list = out.get(r.postId);
        if (list) list.push({ name: r.name, label: r.label });
        else out.set(r.postId, [{ name: r.name, label: r.label }]);
      }
      return out;
    },

    async byName(name: string): Promise<TagRow | undefined> {
      const r = await db.selectFrom('tags').select(['id', 'name', 'label', 'hidden']).where('name', '=', name).executeTakeFirst();
      return r ? { id: r.id, name: r.name, label: r.label, hidden: r.hidden === 1 } : undefined;
    },

    async byId(id: string): Promise<TagRow | undefined> {
      const r = await db.selectFrom('tags').select(['id', 'name', 'label', 'hidden']).where('id', '=', id).executeTakeFirst();
      return r ? { id: r.id, name: r.name, label: r.label, hidden: r.hidden === 1 } : undefined;
    },

    /** Which of these tag names exist and are hidden. */
    async hiddenNames(names: string[]): Promise<Set<string>> {
      if (names.length === 0) return new Set();
      const rows = await db.selectFrom('tags').select('name').where('hidden', '=', 1).where('name', 'in', names).execute();
      return new Set(rows.map((r) => r.name));
    },

    async setHidden(id: string, hidden: boolean): Promise<void> {
      await db.updateTable('tags').set({ hidden: hidden ? 1 : 0 }).where('id', '=', id).execute();
    },

    /** How many public posts use this tag. */
    async publicPostCount(tagId: string): Promise<number> {
      const r = await sql<{ n: number | string }>`
        SELECT COUNT(*) AS n FROM post_tags pt JOIN posts p ON p.id = pt.post_id WHERE pt.tag_id = ${tagId} AND ${publicPost}
      `.execute(db);
      return Number(r.rows[0]?.n ?? 0);
    },

    /**
     * The tags to offer while someone types, most used first. `prefix` is already in standard form (the repo escapes it for LIKE).
     * Only tags of public posts are offered, and never a hidden tag.
     */
    async suggest(prefix: string, limit: number): Promise<TagUsage[]> {
      const r = await sql<{ name: string; label: string; posts: number | string }>`
        SELECT t.name AS name, t.label AS label, COUNT(*) AS posts
        FROM tags t
        JOIN post_tags pt ON pt.tag_id = t.id
        JOIN posts p ON p.id = pt.post_id
        WHERE t.hidden = 0 AND ${publicPost} AND t.name LIKE ${likeEscape(prefix) + '%'} ESCAPE '\\'
        GROUP BY t.id, t.name, t.label
        ORDER BY COUNT(*) DESC, t.name
        LIMIT ${limit}
      `.execute(db);
      return r.rows.map((x) => ({ name: x.name, label: x.label, posts: Number(x.posts) }));
    },

    /**
     * The tags that many DIFFERENT people used since `since`. One person who writes #job ten times counts once, and a tag that only
     * one person uses is never trending. Public posts of active people only.
     */
    async trending(since: string, minPeople: number, limit: number): Promise<TrendingRow[]> {
      const r = await sql<{ name: string; label: string; people: number | string; posts: number | string }>`
        SELECT t.name AS name, t.label AS label, COUNT(DISTINCT p.author_id) AS people, COUNT(DISTINCT p.id) AS posts
        FROM post_tags pt
        JOIN tags t ON t.id = pt.tag_id
        JOIN posts p ON p.id = pt.post_id
        JOIN users u ON u.id = p.author_id
        WHERE t.hidden = 0 AND ${publicPost} AND u.status = 'active' AND pt.created_at >= ${since}
        GROUP BY t.id, t.name, t.label
        HAVING COUNT(DISTINCT p.author_id) >= ${minPeople}
        ORDER BY COUNT(DISTINCT p.author_id) DESC, COUNT(DISTINCT p.id) DESC, t.name
        LIMIT ${limit}
      `.execute(db);
      return r.rows.map((x) => ({ name: x.name, label: x.label, people: Number(x.people), posts: Number(x.posts) }));
    },
  };
}
