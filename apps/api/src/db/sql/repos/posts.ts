import { sql, type Insertable, type Kysely, type RawBuilder, type Selectable } from 'kysely';
import type { DB, PostMediaTable, PostsTable } from '../schema.js';

export type PostMediaRow = Selectable<PostMediaTable>;

export type PostRow = Selectable<PostsTable> & {
  authorName: string;
  authorAvatarUrl: string | null;
  authorCity: string | null;
  groupName: string | null;
};

/** "This post has a picture / a video." Used by the Videos chip of the feed and by the photos tab of a profile. */
const hasMedia = (type: 'image' | 'video') =>
  sql<boolean>`EXISTS (SELECT 1 FROM post_media pm WHERE pm.post_id = posts.id AND pm.type = ${type})`;

/**
 * WHO CAN SEE A POST (one rule, used by every query):
 *  - the author always sees their own posts
 *  - everyone else sees it only if it is visible, not deleted, nobody blocked the other,
 *    and it is public, or friends-only and they are friends, or group-only and they are in the group.
 * The viewer is normally an id. A list of people (the @ list) passes a column, `sql.ref('u.id')`, to ask the SAME rule
 * "may this person see this post?" for every row, so there is never a second copy of the rule.
 */
export function postVisibleTo(viewerId: string | RawBuilder<unknown>) {
  return sql<boolean>`(
    posts.status = 'visible' AND posts.deleted_at IS NULL AND (
      posts.author_id = ${viewerId}
      OR (
        NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = posts.author_id)
             OR (b.blocker_id = posts.author_id AND b.blocked_id = ${viewerId})
        )
        AND (
          posts.audience = 'public'
          OR (posts.audience = 'friends' AND posts.author_id IN (SELECT f.friend_id FROM friendships f WHERE f.user_id = ${viewerId}))
          OR (posts.audience = 'group' AND posts.group_id IN (SELECT gm.group_id FROM group_members gm WHERE gm.user_id = ${viewerId}))
        )
      )
    )
  )`;
}

export function createPostsRepo(db: Kysely<DB>) {
  const base = () =>
    db
      .selectFrom('posts')
      .innerJoin('users as a', 'a.id', 'posts.authorId')
      .leftJoin('groups as g', 'g.id', 'posts.groupId')
      .selectAll('posts')
      .select(['a.name as authorName', 'a.avatarUrl as authorAvatarUrl', 'a.city as authorCity', 'g.name as groupName']);

  return {
    insert: async (row: Insertable<PostsTable>) => {
      await db.insertInto('posts').values(row).execute();
    },

    /** Save the pictures of a new post (in order). Call it in the same transaction as insert. */
    insertMedia: async (rows: Insertable<PostMediaTable>[]) => {
      if (rows.length > 0) await db.insertInto('postMedia').values(rows).execute();
    },

    /** Fill in the size of a video that was posted before the server measured videos. */
    async setVideoSize(url: string, v: { width: number; height: number; durationSec: number | null }): Promise<void> {
      await db.updateTable('postMedia').set(v).where('url', '=', url).where('type', '=', 'video').execute();
    },

    /** Is there any post with a picture or video yet? (The seed script uses it to know whether the demo pictures are already there.) */
    async anyWithMedia(): Promise<boolean> {
      const row = await db.selectFrom('postMedia').select('postId').limit(1).executeTakeFirst();
      return !!row;
    },

    /** The pictures of many posts at once, in the author's order. */
    async mediaOf(postIds: string[]): Promise<Map<string, PostMediaRow[]>> {
      const out = new Map<string, PostMediaRow[]>();
      if (postIds.length === 0) return out;
      const rows = await db.selectFrom('postMedia').selectAll().where('postId', 'in', postIds).orderBy('postId').orderBy('position').execute();
      for (const r of rows) {
        const list = out.get(r.postId);
        if (list) list.push(r);
        else out.set(r.postId, [r]);
      }
      return out;
    },

    /** The post only if this viewer is allowed to see it. */
    byIdVisible: (id: string, viewerId: string): Promise<PostRow | undefined> =>
      base().where('posts.id', '=', id).where(postVisibleTo(viewerId)).executeTakeFirst(),

    /** No visibility check. Only for owner actions that check ownership themselves. */
    byIdRaw: (id: string) =>
      db.selectFrom('posts').selectAll().where('id', '=', id).where('deletedAt', 'is', null).executeTakeFirst(),

    /** Several posts by id, WITHOUT a visibility check (used for the small card of a shared post in chat). */
    async byIdsBasic(ids: string[]): Promise<PostRow[]> {
      if (ids.length === 0) return [];
      return base().where('posts.id', 'in', ids).where('posts.deletedAt', 'is', null).execute();
    },

    async feed(viewerId: string, o: { cursor?: string; limit: number; kind?: string; topic?: string; media?: 'video' }): Promise<PostRow[]> {
      let q = base().where(postVisibleTo(viewerId));
      if (o.cursor) q = q.where('posts.id', '<', o.cursor);
      if (o.kind) q = q.where('posts.kind', '=', o.kind);
      if (o.topic) q = q.where('posts.topic', '=', o.topic);
      if (o.media) q = q.where(hasMedia(o.media));
      return q.orderBy('posts.id', 'desc').limit(o.limit + 1).execute();
    },

    async byAuthor(authorId: string, viewerId: string, o: { cursor?: string; limit: number; mediaOnly?: boolean }): Promise<PostRow[]> {
      let q = base().where('posts.authorId', '=', authorId).where(postVisibleTo(viewerId));
      if (o.mediaOnly) q = q.where(hasMedia('image'));
      if (o.cursor) q = q.where('posts.id', '<', o.cursor);
      return q.orderBy('posts.id', 'desc').limit(o.limit + 1).execute();
    },

    async byGroup(groupId: string, viewerId: string, o: { cursor?: string; limit: number }): Promise<PostRow[]> {
      let q = base().where('posts.groupId', '=', groupId).where(postVisibleTo(viewerId));
      if (o.cursor) q = q.where('posts.id', '<', o.cursor);
      return q.orderBy('posts.id', 'desc').limit(o.limit + 1).execute();
    },

    async softDelete(id: string, at: string): Promise<void> {
      await db.updateTable('posts').set({ deletedAt: at, updatedAt: at }).where('id', '=', id).execute();
    },

    async setStatus(id: string, status: 'visible' | 'hidden' | 'removed', at: string): Promise<void> {
      await db.updateTable('posts').set({ status, updatedAt: at }).where('id', '=', id).execute();
    },

    async adjustLikes(id: string, delta: 1 | -1): Promise<void> {
      await db.updateTable('posts').set((eb) => ({ likeCount: eb('likeCount', '+', delta) })).where('id', '=', id).execute();
    },
    async adjustReplies(id: string, delta: 1 | -1): Promise<void> {
      await db.updateTable('posts').set((eb) => ({ replyCount: eb('replyCount', '+', delta) })).where('id', '=', id).execute();
    },
    async incShares(id: string): Promise<void> {
      await db.updateTable('posts').set((eb) => ({ shareCount: eb('shareCount', '+', 1) })).where('id', '=', id).execute();
    },
    async incViews(id: string): Promise<void> {
      await db.updateTable('posts').set((eb) => ({ viewCount: eb('viewCount', '+', 1) })).where('id', '=', id).execute();
    },

    /** true only if the question had no accepted answer yet (so two answers can never both win). */
    async markSolved(id: string, replyId: string, at: string): Promise<boolean> {
      const res = await db
        .updateTable('posts')
        .set({ solvedReplyId: replyId, solvedAt: at, updatedAt: at })
        .where('id', '=', id)
        .where('solvedReplyId', 'is', null)
        .executeTakeFirst();
      return Number(res.numUpdatedRows) > 0;
    },
  };
}
