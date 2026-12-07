import type { Insertable, Kysely, Selectable } from 'kysely';
import type { DB, RepliesTable } from '../schema.js';

export type ReplyRow = Selectable<RepliesTable> & {
  authorName: string;
  authorAvatarUrl: string | null;
  authorCity: string | null;
};

export function createRepliesRepo(db: Kysely<DB>) {
  const base = () =>
    db
      .selectFrom('replies')
      .innerJoin('users as a', 'a.id', 'replies.authorId')
      .selectAll('replies')
      .select(['a.name as authorName', 'a.avatarUrl as authorAvatarUrl', 'a.city as authorCity'])
      .where('replies.deletedAt', 'is', null)
      .where('replies.status', '=', 'visible');

  return {
    insert: async (row: Insertable<RepliesTable>) => {
      await db.insertInto('replies').values(row).execute();
    },
    byId: (id: string): Promise<ReplyRow | undefined> => base().where('replies.id', '=', id).executeTakeFirst(),
    async byIds(ids: string[]): Promise<ReplyRow[]> {
      if (ids.length === 0) return [];
      return base().where('replies.id', 'in', ids).execute();
    },
    /**
     * All comments of one post (every level), oldest first. The service puts the best ones on top.
     * 300 is a safety limit: it keeps one huge thread from making the page slow.
     */
    listByPost(postId: string, hiddenAuthorIds: string[]): Promise<ReplyRow[]> {
      let q = base().where('replies.postId', '=', postId);
      if (hiddenAuthorIds.length) q = q.where('replies.authorId', 'not in', hiddenAuthorIds);
      return q.orderBy('replies.id', 'asc').limit(300).execute();
    },
    async setStatus(id: string, status: 'visible' | 'hidden' | 'removed'): Promise<void> {
      await db.updateTable('replies').set({ status }).where('id', '=', id).execute();
    },
    async adjustHelpful(id: string, delta: 1 | -1): Promise<void> {
      await db.updateTable('replies').set((eb) => ({ helpfulCount: eb('helpfulCount', '+', delta) })).where('id', '=', id).execute();
    },
  };
}
