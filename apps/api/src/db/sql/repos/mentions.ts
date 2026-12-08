import { sql, type Kysely } from 'kysely';
import type { DB } from '../schema.js';
import { postVisibleTo } from './posts.js';

/** One checked mention as it is stored: who, and where "@Name" starts and how long it is (the "@" is included). */
export interface MentionRow {
  replyId: string;
  userId: string;
  placeStart: number;
  placeLength: number;
}

/** What the picker may show about a person: picture, name and city. Never a phone number. */
export interface MentionCandidate {
  id: string;
  name: string;
  avatarUrl: string | null;
  city: string | null;
}

export function createMentionsRepo(db: Kysely<DB>) {
  return {
    /** Save the mentions of a new comment. Call it in the same transaction as the comment. */
    async insertMany(rows: MentionRow[]): Promise<void> {
      if (rows.length > 0) await db.insertInto('replyMentions').values(rows).execute();
    },

    /** The mentions of many comments at once, in text order. A person who left (deleted account) is not a link any more. */
    async forReplies(replyIds: string[]): Promise<Map<string, MentionRow[]>> {
      const out = new Map<string, MentionRow[]>();
      if (replyIds.length === 0) return out;
      const rows = await db
        .selectFrom('replyMentions as m')
        .innerJoin('users as u', 'u.id', 'm.userId')
        .select(['m.replyId', 'm.userId', 'm.placeStart', 'm.placeLength'])
        .where('m.replyId', 'in', replyIds)
        .where('u.status', '=', 'active')
        .orderBy('m.replyId')
        .orderBy('m.placeStart')
        .execute();
      for (const r of rows) {
        const list = out.get(r.replyId);
        if (list) list.push(r);
        else out.set(r.replyId, [r]);
      }
      return out;
    },

    /** GDPR: forget every mention OF this person and every mention written BY this person. */
    async eraseUser(userId: string): Promise<void> {
      await db.deleteFrom('replyMentions').where('userId', '=', userId).execute();
      await db
        .deleteFrom('replyMentions')
        .where('replyId', 'in', db.selectFrom('replies').select('id').where('authorId', '=', userId))
        .execute();
    },

    /**
     * Who the @ list may offer for a comment on this post. ONLY three groups, never "all users":
     *   rank 0  the viewer's friends
     *   rank 1  people who already wrote in this post (and the author of the post)
     *   rank 2  friends of the viewer's friends
     * The list is cut down to people who (a) are active, (b) have no block with the viewer in either direction, (c) are not the
     * viewer, (d) are allowed to see this post (the one shared rule, postVisibleTo, so a private group offers only its members),
     * and (e) have a name that starts with what was typed, or a word of the name that does ("ara" finds "Jannat Ara").
     * `prefix` must already be lower case, without accents, and without LIKE signs (see normalizeName and likeSafe).
     */
    async suggest(o: { viewerId: string; postId: string; prefix: string; limit: number }): Promise<MentionCandidate[]> {
      const { viewerId, postId, limit } = o;
      const startsWith = `${o.prefix}%`;
      const wordStartsWith = `% ${o.prefix}%`;
      const result = await sql<MentionCandidate>`
        SELECT u.id AS id, u.name AS name, u.avatar_url AS avatar_url, u.city AS city
        FROM (
          SELECT f.friend_id AS user_id, 0 AS rank FROM friendships f WHERE f.user_id = ${viewerId}
          UNION ALL
          SELECT r.author_id AS user_id, 1 AS rank FROM replies r WHERE r.post_id = ${postId} AND r.deleted_at IS NULL AND r.status = 'visible'
          UNION ALL
          SELECT p.author_id AS user_id, 1 AS rank FROM posts p WHERE p.id = ${postId}
          UNION ALL
          SELECT f2.friend_id AS user_id, 2 AS rank FROM friendships f1 JOIN friendships f2 ON f2.user_id = f1.friend_id WHERE f1.user_id = ${viewerId}
        ) c
        JOIN users u ON u.id = c.user_id
        WHERE u.status = 'active'
          AND u.name_lower <> ''
          AND u.id <> ${viewerId}
          AND (u.name_lower LIKE ${startsWith} OR u.name_lower LIKE ${wordStartsWith})
          AND NOT EXISTS (
            SELECT 1 FROM blocks b
            WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ${viewerId})
          )
          AND EXISTS (SELECT 1 FROM posts WHERE posts.id = ${postId} AND ${postVisibleTo(sql.ref('u.id'))})
        GROUP BY u.id, u.name, u.name_lower, u.avatar_url, u.city
        ORDER BY MIN(c.rank), u.name_lower, u.id
        LIMIT ${limit}
      `.execute(db);
      return result.rows;
    },
  };
}
