import type { Kysely, Selectable } from 'kysely';
import { likeSafe } from '../../../lib/text.js';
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
    async list(viewerId: string, o: { filter: 'all' | 'mine' | 'city' | 'topic'; q?: string }): Promise<GroupRow[]> {
      let q = withJoined(viewerId);
      if (o.filter === 'mine') q = q.where('gm.userId', 'is not', null);
      if (o.filter === 'city') q = q.where('groups.kind', 'in', ['city', 'region']);
      if (o.filter === 'topic') q = q.where('groups.kind', '=', 'topic');
      if (o.q) {
        const needle = likeSafe(o.q.toLowerCase());
        if (!needle) return []; // a search made only of % or _ finds nothing (it must not match everything)
        const like = `%${needle}%`;
        q = q.where((eb) => eb.or([eb(eb.fn('lower', ['groups.name']), 'like', like), eb(eb.fn('lower', ['groups.about']), 'like', like)]));
      }
      const rows = await q.orderBy('groups.kind').orderBy('groups.name').execute();
      return rows.map(toRow);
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
