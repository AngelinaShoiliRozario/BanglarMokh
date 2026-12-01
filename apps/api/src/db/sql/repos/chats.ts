import { sql, type Insertable, type Kysely, type Selectable } from 'kysely';
import type { ConversationMembersTable, ConversationsTable, DB, MessagesTable } from '../schema.js';

export type ConversationRow = Selectable<ConversationsTable>;
export type MemberRow = Selectable<ConversationMembersTable> & {
  name: string;
  avatarUrl: string | null;
  city: string | null;
  lastSeenAt: string | null;
};
export type MessageRow = Selectable<MessagesTable> & {
  senderName: string;
  senderAvatarUrl: string | null;
  senderCity: string | null;
};
export interface ListRow extends ConversationRow {
  muted: number;
  lastReadMessageId: string | null;
  lmType: string | null;
  lmText: string | null;
  lmSenderId: string | null;
  lmSenderName: string | null;
  lmCreatedAt: string | null;
  unreadCount: number;
}
export interface PreviewRow {
  conversationId: string;
  id: string;
  name: string;
  avatarUrl: string | null;
  city: string | null;
  lastSeenAt: string | null;
}

export const directKey = (a: string, b: string): string => [a, b].sort().join(':');

export function createChatsRepo(db: Kysely<DB>) {
  return {
    insertConversation: async (row: Insertable<ConversationsTable>) => {
      await db.insertInto('conversations').values(row).execute();
    },
    byId: (id: string) => db.selectFrom('conversations').selectAll().where('id', '=', id).executeTakeFirst(),
    byDirectKey: (key: string) => db.selectFrom('conversations').selectAll().where('directKey', '=', key).executeTakeFirst(),

    async setContext(id: string, context: 'marketplace' | null): Promise<void> {
      await db.updateTable('conversations').set({ context }).where('id', '=', id).execute();
    },

    async updateConversation(id: string, patch: { title?: string; photoUrl?: string | null; adminsOnlyEdit?: number }): Promise<void> {
      await db.updateTable('conversations').set(patch).where('id', '=', id).execute();
    },

    async addMembers(rows: Array<{ conversationId: string; userId: string; role: 'admin' | 'member'; joinedAt: string }>): Promise<void> {
      if (rows.length === 0) return;
      await db
        .insertInto('conversationMembers')
        .values(rows.map((r) => ({ ...r, muted: 0, lastReadMessageId: null })))
        .onConflict((oc) => oc.doNothing())
        .execute();
    },

    membership: (conversationId: string, userId: string) =>
      db.selectFrom('conversationMembers').selectAll().where('conversationId', '=', conversationId).where('userId', '=', userId).executeTakeFirst(),

    async members(conversationId: string): Promise<MemberRow[]> {
      return db
        .selectFrom('conversationMembers as cm')
        .innerJoin('users as u', 'u.id', 'cm.userId')
        .selectAll('cm')
        .select(['u.name as name', 'u.avatarUrl as avatarUrl', 'u.city as city', 'u.lastSeenAt as lastSeenAt'])
        .where('cm.conversationId', '=', conversationId)
        .orderBy('cm.joinedAt')
        .orderBy('cm.userId')
        .execute();
    },

    async removeMember(conversationId: string, userId: string): Promise<void> {
      await db.deleteFrom('conversationMembers').where('conversationId', '=', conversationId).where('userId', '=', userId).execute();
    },
    async setRole(conversationId: string, userId: string, role: 'admin' | 'member'): Promise<void> {
      await db.updateTable('conversationMembers').set({ role }).where('conversationId', '=', conversationId).where('userId', '=', userId).execute();
    },
    async setMuted(conversationId: string, userId: string, muted: boolean): Promise<void> {
      await db.updateTable('conversationMembers').set({ muted: muted ? 1 : 0 }).where('conversationId', '=', conversationId).where('userId', '=', userId).execute();
    },

    /** The chat list: my conversations with the last message and my unread count, newest first. */
    async listForUser(userId: string): Promise<ListRow[]> {
      const rows = await db
        .selectFrom('conversationMembers as cm')
        .innerJoin('conversations as c', 'c.id', 'cm.conversationId')
        .leftJoin('messages as lm', 'lm.id', 'c.lastMessageId')
        .leftJoin('users as lu', 'lu.id', 'lm.senderId')
        .selectAll('c')
        .select([
          'cm.muted as muted',
          'cm.lastReadMessageId as lastReadMessageId',
          'lm.type as lmType',
          'lm.text as lmText',
          'lm.senderId as lmSenderId',
          'lu.name as lmSenderName',
          'lm.createdAt as lmCreatedAt',
          sql<number>`(
            SELECT CAST(COUNT(*) AS INTEGER) FROM messages m
            WHERE m.conversation_id = c.id AND m.sender_id <> ${userId} AND m.deleted_at IS NULL
              AND (cm.last_read_message_id IS NULL OR m.id > cm.last_read_message_id)
          )`.as('unreadCount'),
        ])
        .where('cm.userId', '=', userId)
        .orderBy(sql`COALESCE(c.last_message_at, c.created_at)`, 'desc')
        .limit(200)
        .execute();
      return rows as ListRow[];
    },

    /** Up to two OTHER members of each conversation: the peer of a direct chat, or the double avatar of a group. */
    async previews(conversationIds: string[], viewerId: string): Promise<PreviewRow[]> {
      if (conversationIds.length === 0) return [];
      const res = await sql<PreviewRow>`
        SELECT t.conversation_id AS "conversationId", t.id AS "id", t.name AS "name",
               t.avatar_url AS "avatarUrl", t.city AS "city", t.last_seen_at AS "lastSeenAt"
        FROM (
          SELECT cm.conversation_id, u.id, u.name, u.avatar_url, u.city, u.last_seen_at,
                 ROW_NUMBER() OVER (PARTITION BY cm.conversation_id ORDER BY cm.joined_at, cm.user_id) AS rn
          FROM conversation_members cm
          INNER JOIN users u ON u.id = cm.user_id
          WHERE cm.conversation_id IN (${sql.join(conversationIds)}) AND cm.user_id <> ${viewerId}
        ) t
        WHERE t.rn <= 2
      `.execute(db);
      return res.rows;
    },

    async memberCounts(conversationIds: string[]): Promise<Map<string, number>> {
      const out = new Map<string, number>();
      if (conversationIds.length === 0) return out;
      const rows = await db
        .selectFrom('conversationMembers')
        .select(['conversationId', (eb) => eb.fn.countAll().as('n')])
        .where('conversationId', 'in', conversationIds)
        .groupBy('conversationId')
        .execute();
      for (const r of rows) out.set(r.conversationId, Number(r.n));
      return out;
    },

    /** How many of my conversations have something new (muted chats are not counted). */
    async unreadConversationCount(userId: string): Promise<number> {
      const res = await sql<{ n: number }>`
        SELECT CAST(COUNT(*) AS INTEGER) AS n
        FROM conversation_members cm
        WHERE cm.user_id = ${userId} AND cm.muted = 0 AND EXISTS (
          SELECT 1 FROM messages m
          WHERE m.conversation_id = cm.conversation_id AND m.sender_id <> ${userId} AND m.deleted_at IS NULL
            AND (cm.last_read_message_id IS NULL OR m.id > cm.last_read_message_id)
        )
      `.execute(db);
      return Number(res.rows[0]?.n ?? 0);
    },

    insertMessage: async (row: Insertable<MessagesTable>) => {
      await db.insertInto('messages').values(row).execute();
      await db.updateTable('conversations').set({ lastMessageId: row.id, lastMessageAt: row.createdAt }).where('id', '=', row.conversationId).execute();
    },

    messageById: (id: string) => db.selectFrom('messages').selectAll().where('id', '=', id).where('deletedAt', 'is', null).executeTakeFirst(),

    /** One message together with who sent it. */
    messageRow: (id: string): Promise<MessageRow | undefined> =>
      db
        .selectFrom('messages')
        .innerJoin('users as s', 's.id', 'messages.senderId')
        .selectAll('messages')
        .select(['s.name as senderName', 's.avatarUrl as senderAvatarUrl', 's.city as senderCity'])
        .where('messages.id', '=', id)
        .where('messages.deletedAt', 'is', null)
        .executeTakeFirst(),

    /** Older page (before) or newer messages (after). Always returned oldest-first. */
    async messages(conversationId: string, o: { before?: string; after?: string; limit: number }): Promise<{ rows: MessageRow[]; hasMore: boolean }> {
      let q = db
        .selectFrom('messages')
        .innerJoin('users as s', 's.id', 'messages.senderId')
        .selectAll('messages')
        .select(['s.name as senderName', 's.avatarUrl as senderAvatarUrl', 's.city as senderCity'])
        .where('messages.conversationId', '=', conversationId)
        .where('messages.deletedAt', 'is', null);
      if (o.after) {
        const rows = await q.where('messages.id', '>', o.after).orderBy('messages.id', 'asc').limit(o.limit).execute();
        return { rows, hasMore: false };
      }
      if (o.before) q = q.where('messages.id', '<', o.before);
      const rows = await q.orderBy('messages.id', 'desc').limit(o.limit + 1).execute();
      const hasMore = rows.length > o.limit;
      return { rows: rows.slice(0, o.limit).reverse(), hasMore };
    },

    /** Move my read marker forward (never backwards). */
    async setLastRead(conversationId: string, userId: string, messageId: string): Promise<void> {
      await db
        .updateTable('conversationMembers')
        .set({ lastReadMessageId: messageId })
        .where('conversationId', '=', conversationId)
        .where('userId', '=', userId)
        .where((eb) => eb.or([eb('lastReadMessageId', 'is', null), eb('lastReadMessageId', '<', messageId)]))
        .execute();
    },

    async readMarkers(conversationId: string): Promise<Array<{ userId: string; lastReadMessageId: string | null }>> {
      return db.selectFrom('conversationMembers').select(['userId', 'lastReadMessageId']).where('conversationId', '=', conversationId).execute();
    },
  };
}
