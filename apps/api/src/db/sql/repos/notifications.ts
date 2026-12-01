import type { Kysely, Selectable } from 'kysely';
import type { DB, NotificationsTable } from '../schema.js';

export type NotificationRow = Selectable<NotificationsTable> & {
  actorName: string | null;
  actorAvatarUrl: string | null;
  actorCity: string | null;
};

export function createNotificationsRepo(db: Kysely<DB>) {
  return {
    insert: async (row: { id: string; userId: string; type: string; actorId: string | null; targetType: string | null; targetId: string | null; data: string; createdAt: string }) => {
      await db.insertInto('notifications').values({ ...row, readAt: null }).execute();
    },

    list(userId: string, o: { cursor?: string; limit: number }): Promise<NotificationRow[]> {
      let q = db
        .selectFrom('notifications as n')
        .leftJoin('users as a', 'a.id', 'n.actorId')
        .selectAll('n')
        .select(['a.name as actorName', 'a.avatarUrl as actorAvatarUrl', 'a.city as actorCity'])
        .where('n.userId', '=', userId);
      if (o.cursor) q = q.where('n.id', '<', o.cursor);
      return q.orderBy('n.id', 'desc').limit(o.limit + 1).execute();
    },

    async markAllRead(userId: string, now: string): Promise<void> {
      await db.updateTable('notifications').set({ readAt: now }).where('userId', '=', userId).where('readAt', 'is', null).execute();
    },
    async markRead(id: string, userId: string, now: string): Promise<void> {
      await db.updateTable('notifications').set({ readAt: now }).where('id', '=', id).where('userId', '=', userId).where('readAt', 'is', null).execute();
    },
    /** Unread news of only some kinds (for the dots on the Jobs and Services tabs). */
    async unreadCountOfTypes(userId: string, types: string[]): Promise<number> {
      const row = await db
        .selectFrom('notifications')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('userId', '=', userId)
        .where('readAt', 'is', null)
        .where('type', 'in', types)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
    async unreadCount(userId: string): Promise<number> {
      const row = await db
        .selectFrom('notifications')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('userId', '=', userId)
        .where('readAt', 'is', null)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
  };
}
