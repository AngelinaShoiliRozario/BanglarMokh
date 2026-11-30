import type { Kysely } from 'kysely';
import type { DB } from '../schema.js';

export type ReactionKind = 'post_like' | 'post_save' | 'reply_helpful' | 'story_like' | 'story_view' | 'follow' | 'post_view';

export function createReactionsRepo(db: Kysely<DB>) {
  return {
    /** true if this is new. Safe to call twice (double tap, retry): the second call returns false. */
    async add(userId: string, kind: ReactionKind, targetId: string, now: string): Promise<boolean> {
      const res = await db
        .insertInto('reactions')
        .values({ userId, kind, targetId, createdAt: now })
        .onConflict((oc) => oc.doNothing())
        .executeTakeFirst();
      return Number(res.numInsertedOrUpdatedRows ?? 0) > 0;
    },

    /** true if something was removed. */
    async remove(userId: string, kind: ReactionKind, targetId: string): Promise<boolean> {
      const res = await db
        .deleteFrom('reactions')
        .where('userId', '=', userId)
        .where('kind', '=', kind)
        .where('targetId', '=', targetId)
        .executeTakeFirst();
      return Number(res.numDeletedRows) > 0;
    },

    /** Which of these targets has the user reacted to? One query for a whole page. */
    async among(userId: string, kind: ReactionKind, targetIds: string[]): Promise<Set<string>> {
      if (targetIds.length === 0) return new Set();
      const rows = await db
        .selectFrom('reactions')
        .select('targetId')
        .where('userId', '=', userId)
        .where('kind', '=', kind)
        .where('targetId', 'in', targetIds)
        .execute();
      return new Set(rows.map((r) => r.targetId));
    },
  };
}
