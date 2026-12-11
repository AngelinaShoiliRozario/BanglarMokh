import { sql, type Kysely, type Selectable } from 'kysely';
import { lowerContains } from '../like.js';
import type { DB, GroupsTable } from '../schema.js';

export type GroupRow = Selectable<GroupsTable> & { joined: boolean };

export function createGroupsRepo(db: Kysely<DB>) {
  const withJoined = (viewerId: string) =>
    db
      .selectFrom('groups')
      .leftJoin('groupMembers as gm', (j) => j.onRef('gm.groupId', '=', 'groups.id').on('gm.userId', '=', viewerId))
      .selectAll('groups')
      .select('gm.userId as joinedBy');

  const toRow = (r: Selectable<GroupsTable> & { joinedBy: string | null }): GroupRow => {
    const { joinedBy, ...rest } = r;
    return { ...rest, joined: joinedBy !== null };
  };

  return {
    /** `words` are lower case: each must be found in the name or in the "about" text. */
    async list(viewerId: string, o: { filter: 'all' | 'mine' | 'city' | 'topic'; words?: string[]; limit?: number }): Promise<GroupRow[]> {
      let q = withJoined(viewerId);
      if (o.filter === 'mine') q = q.where('gm.userId', 'is not', null);
      if (o.filter === 'city') q = q.where('groups.kind', 'in', ['city', 'region']);
      if (o.filter === 'topic') q = q.where('groups.kind', '=', 'topic');
      for (const w of o.words ?? []) q = q.where(sql<boolean>`(${lowerContains('groups.name', w)} OR ${lowerContains('groups.about', w)})`);
      q = q.orderBy('groups.kind').orderBy('groups.name');
      if (o.limit) q = q.limit(o.limit);
      const rows = await q.execute();
      return rows.map(toRow);
    },

    /** How many groups match the words, counted up to `cap`. */
    async count(words: string[], cap: number): Promise<number> {
      let inner = db.selectFrom('groups').select(sql<number>`1`.as('one'));
      for (const w of words) inner = inner.where(sql<boolean>`(${lowerContains('groups.name', w)} OR ${lowerContains('groups.about', w)})`);
      const row = await db
        .selectFrom(inner.limit(cap).as('matches'))
        .select((eb) => eb.fn.countAll().as('n'))
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    async byId(id: string, viewerId: string): Promise<GroupRow | undefined> {
      const r = await withJoined(viewerId).where('groups.id', '=', id).executeTakeFirst();
      return r ? toRow(r) : undefined;
    },

    /** Add a member. Returns true if they were not a member yet. Call it inside a transaction. */
    async join(groupId: string, userId: string, now: string): Promise<boolean> {
      const res = await db
        .insertInto('groupMembers')
        .values({ groupId, userId, role: 'member', joinedAt: now })
        .onConflict((oc) => oc.doNothing())
        .executeTakeFirst();
      const inserted = Number(res.numInsertedOrUpdatedRows ?? 0) > 0;
      if (inserted) {
        await db.updateTable('groups').set((eb) => ({ memberCount: eb('memberCount', '+', 1) })).where('id', '=', groupId).execute();
      }
      return inserted;
    },

    async leave(groupId: string, userId: string): Promise<boolean> {
      const res = await db.deleteFrom('groupMembers').where('groupId', '=', groupId).where('userId', '=', userId).executeTakeFirst();
      const removed = Number(res.numDeletedRows) > 0;
      if (removed) {
        await db.updateTable('groups').set((eb) => ({ memberCount: eb('memberCount', '-', 1) })).where('id', '=', groupId).execute();
      }
      return removed;
    },

    async countJoined(userId: string): Promise<number> {
      const row = await db
        .selectFrom('groupMembers')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('userId', '=', userId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    async isMember(groupId: string, userId: string): Promise<boolean> {
      const row = await db.selectFrom('groupMembers').select('userId').where('groupId', '=', groupId).where('userId', '=', userId).executeTakeFirst();
      return !!row;
    },

    bySlug: (slug: string) => db.selectFrom('groups').selectAll().where('slug', '=', slug).executeTakeFirst(),
  };
}
