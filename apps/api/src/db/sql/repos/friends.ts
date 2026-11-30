import type { Kysely, Selectable } from 'kysely';
import type { DB, FriendRequestsTable, UsersTable } from '../schema.js';

export type FriendUserRow = Pick<Selectable<UsersTable>, 'id' | 'name' | 'avatarUrl' | 'city' | 'district' | 'lastSeenAt'>;
export type RequestRow = Selectable<FriendRequestsTable>;

const userCols = ['u.id as id', 'u.name as name', 'u.avatarUrl as avatarUrl', 'u.city as city', 'u.district as district', 'u.lastSeenAt as lastSeenAt'] as const;

export function createFriendsRepo(db: Kysely<DB>) {
  return {
    async areFriends(a: string, b: string): Promise<boolean> {
      const row = await db.selectFrom('friendships').select('userId').where('userId', '=', a).where('friendId', '=', b).executeTakeFirst();
      return !!row;
    },

    async count(userId: string): Promise<number> {
      const row = await db
        .selectFrom('friendships')
        .innerJoin('users as u', 'u.id', 'friendships.friendId')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('friendships.userId', '=', userId)
        .where('u.status', '=', 'active')
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    async friendIds(userId: string): Promise<string[]> {
      const rows = await db.selectFrom('friendships').select('friendId').where('userId', '=', userId).execute();
      return rows.map((r) => r.friendId);
    },

    /** Friends, most recently active first. */
    list(userId: string, limit: number): Promise<FriendUserRow[]> {
      return db
        .selectFrom('friendships')
        .innerJoin('users as u', 'u.id', 'friendships.friendId')
        .select([...userCols])
        .where('friendships.userId', '=', userId)
        .where('u.status', '=', 'active')
        .orderBy('u.lastSeenAt', 'desc')
        .limit(limit)
        .execute();
    },

    /** Make two people friends (two rows). Safe to call twice. */
    async createFriendship(a: string, b: string, now: string): Promise<void> {
      await db
        .insertInto('friendships')
        .values([
          { userId: a, friendId: b, createdAt: now },
          { userId: b, friendId: a, createdAt: now },
        ])
        .onConflict((oc) => oc.doNothing())
        .execute();
    },

    async removeFriendship(a: string, b: string): Promise<void> {
      await db
        .deleteFrom('friendships')
        .where((eb) => eb.or([eb.and([eb('userId', '=', a), eb('friendId', '=', b)]), eb.and([eb('userId', '=', b), eb('friendId', '=', a)])]))
        .execute();
    },

    /** How many friends does the viewer share with each of these people? */
    async mutualCounts(viewerId: string, otherIds: string[]): Promise<Map<string, number>> {
      const out = new Map<string, number>();
      if (otherIds.length === 0) return out;
      const rows = await db
        .selectFrom('friendships as a')
        .innerJoin('friendships as b', 'b.friendId', 'a.friendId')
        .select(['b.userId as otherId', (eb) => eb.fn.countAll().as('n')])
        .where('a.userId', '=', viewerId)
        .where('b.userId', 'in', otherIds)
        .groupBy('b.userId')
        .execute();
      for (const r of rows) out.set(r.otherId, Number(r.n));
      return out;
    },

    /**
     * People you may know: not you, not already friends, nobody blocked, no request waiting for YOUR answer.
     * Same home district first, then same city.
     */
    async suggestions(viewerId: string, o: { district: string | null; city: string | null; limit: number }): Promise<FriendUserRow[]> {
      let q = db
        .selectFrom('users as u')
        .select([...userCols])
        .where('u.id', '!=', viewerId)
        .where('u.status', '=', 'active')
        .where('u.name', '!=', '')
        .where('u.id', 'not in', db.selectFrom('friendships').select('friendId').where('userId', '=', viewerId))
        .where('u.id', 'not in', db.selectFrom('blocks').select('blockedId').where('blockerId', '=', viewerId))
        .where('u.id', 'not in', db.selectFrom('blocks').select('blockerId').where('blockedId', '=', viewerId))
        .where('u.id', 'not in', db.selectFrom('friendRequests').select('fromId').where('toId', '=', viewerId).where('status', '=', 'pending'));
      if (o.district || o.city) {
        q = q.where((eb) => {
          const parts = [];
          if (o.district) parts.push(eb('u.district', '=', o.district));
          if (o.city) parts.push(eb('u.city', '=', o.city));
          return eb.or(parts);
        });
      }
      return q.orderBy('u.id', 'desc').limit(o.limit).execute();
    },

    requests: {
      byId: (id: string) => db.selectFrom('friendRequests').selectAll().where('id', '=', id).executeTakeFirst(),

      /** A pending request between two people, in either direction. */
      pendingBetween: (a: string, b: string) =>
        db
          .selectFrom('friendRequests')
          .selectAll()
          .where('status', '=', 'pending')
          .where((eb) => eb.or([eb.and([eb('fromId', '=', a), eb('toId', '=', b)]), eb.and([eb('fromId', '=', b), eb('toId', '=', a)])]))
          .executeTakeFirst(),

      /** Any earlier request row for this exact direction (the pair is unique, so a new request re-opens it). */
      byPair: (fromId: string, toId: string) =>
        db.selectFrom('friendRequests').selectAll().where('fromId', '=', fromId).where('toId', '=', toId).executeTakeFirst(),

      insert: async (row: { id: string; fromId: string; toId: string; createdAt: string }) => {
        await db.insertInto('friendRequests').values({ ...row, status: 'pending', respondedAt: null }).execute();
      },

      async reopen(id: string, now: string): Promise<void> {
        await db.updateTable('friendRequests').set({ status: 'pending', createdAt: now, respondedAt: null }).where('id', '=', id).execute();
      },

      /** true only if it was still pending (so accept and decline cannot both win). */
      async resolve(id: string, status: 'accepted' | 'declined' | 'canceled', now: string): Promise<boolean> {
        const res = await db
          .updateTable('friendRequests')
          .set({ status, respondedAt: now })
          .where('id', '=', id)
          .where('status', '=', 'pending')
          .executeTakeFirst();
        return Number(res.numUpdatedRows) > 0;
      },

      async cancelBetween(a: string, b: string, now: string): Promise<void> {
        await db
          .updateTable('friendRequests')
          .set({ status: 'canceled', respondedAt: now })
          .where('status', '=', 'pending')
          .where((eb) => eb.or([eb.and([eb('fromId', '=', a), eb('toId', '=', b)]), eb.and([eb('fromId', '=', b), eb('toId', '=', a)])]))
          .execute();
      },

      incoming(userId: string, limit: number): Promise<Array<RequestRow & FriendUserRow & { requestId: string }>> {
        return db
          .selectFrom('friendRequests as r')
          .innerJoin('users as u', 'u.id', 'r.fromId')
          .select(['r.id as requestId', 'r.id as id', 'r.fromId', 'r.toId', 'r.status', 'r.createdAt', 'r.respondedAt', 'u.name as name', 'u.avatarUrl as avatarUrl', 'u.city as city', 'u.district as district', 'u.lastSeenAt as lastSeenAt'])
          .where('r.toId', '=', userId)
          .where('r.status', '=', 'pending')
          .where('u.status', '=', 'active')
          .orderBy('r.createdAt', 'desc')
          .limit(limit)
          .execute() as never;
      },

      async pendingCount(userId: string): Promise<number> {
        const row = await db
          .selectFrom('friendRequests')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('toId', '=', userId)
          .where('status', '=', 'pending')
          .executeTakeFirst();
        return Number(row?.n ?? 0);
      },

      /** Pending requests the viewer sent, keyed by receiver: shows "Requested" on suggestions. */
      async outgoing(userId: string, toIds: string[]): Promise<Map<string, string>> {
        const out = new Map<string, string>();
        if (toIds.length === 0) return out;
        const rows = await db
          .selectFrom('friendRequests')
          .select(['id', 'toId'])
          .where('fromId', '=', userId)
          .where('status', '=', 'pending')
          .where('toId', 'in', toIds)
          .execute();
        for (const r of rows) out.set(r.toId, r.id);
        return out;
      },
    },
  };
}
