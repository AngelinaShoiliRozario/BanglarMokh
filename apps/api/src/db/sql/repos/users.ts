import type { Insertable, Kysely, Selectable } from 'kysely';
import { normalizeName } from '../../../lib/text.js';
import type { DB, UsersTable } from '../schema.js';

export type UserRow = Selectable<UsersTable>;
export type UserPatch = Partial<Omit<UsersTable, 'id' | 'phoneHash' | 'createdAt'>>;

export function createUsersRepo(db: Kysely<DB>) {
  return {
    byId: (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),

    async byIds(ids: string[]): Promise<UserRow[]> {
      if (ids.length === 0) return [];
      return db.selectFrom('users').selectAll().where('id', 'in', ids).execute();
    },

    byPhoneHash: (hash: string) => db.selectFrom('users').selectAll().where('phoneHash', '=', hash).executeTakeFirst(),

    async insert(input: { id: string; phoneHash: string; phoneCountry: string; now: string }): Promise<void> {
      const row: Insertable<UsersTable> = {
        id: input.id,
        phoneHash: input.phoneHash,
        phoneCountry: input.phoneCountry,
        name: '',
        nameLower: '',
        nameBn: null,
        bio: '',
        city: null,
        district: null,
        area: null,
        speaks: null,
        avatarUrl: null,
        coverUrl: null,
        uiLang: 'en',
        mentionAlerts: 'everyone',
        helpedCount: 0,
        status: 'active',
        lastSeenAt: input.now,
        createdAt: input.now,
        updatedAt: input.now,
        deletedAt: null,
      };
      await db.insertInto('users').values(row).execute();
    },

    async update(id: string, patch: UserPatch, now: string): Promise<void> {
      const set: UserPatch = { ...patch, updatedAt: now };
      if (patch.name !== undefined) set.nameLower = normalizeName(patch.name);
      await db.updateTable('users').set(set).where('id', '=', id).execute();
    },

    async touchLastSeen(id: string, at: string): Promise<void> {
      await db.updateTable('users').set({ lastSeenAt: at }).where('id', '=', id).execute();
    },

    /** Names that start with the text (case and accent free). Skips deleted and suspended users. */
    async searchByNamePrefix(prefixLower: string, limit: number, excludeIds: string[]): Promise<UserRow[]> {
      let q = db
        .selectFrom('users')
        .selectAll()
        .where('status', '=', 'active')
        .where('nameLower', '!=', '')
        .where('nameLower', 'like', `${prefixLower}%`);
      if (excludeIds.length) q = q.where('id', 'not in', excludeIds);
      return q.orderBy('nameLower').limit(limit).execute();
    },

    /** Atomic +1, returns the new number. */
    async incHelped(id: string): Promise<number> {
      const row = await db
        .updateTable('users')
        .set((eb) => ({ helpedCount: eb('helpedCount', '+', 1) }))
        .where('id', '=', id)
        .returning('helpedCount')
        .executeTakeFirst();
      return row?.helpedCount ?? 0;
    },

    /** GDPR: hide everything this person wrote (posts, answers, stories, messages). */
    async eraseContent(userId: string, now: string): Promise<void> {
      await db.updateTable('posts').set({ deletedAt: now, updatedAt: now }).where('authorId', '=', userId).where('deletedAt', 'is', null).execute();
      await db.updateTable('replies').set({ deletedAt: now }).where('authorId', '=', userId).where('deletedAt', 'is', null).execute();
      await db.updateTable('stories').set({ deletedAt: now }).where('authorId', '=', userId).where('deletedAt', 'is', null).execute();
      await db.updateTable('messages').set({ deletedAt: now }).where('senderId', '=', userId).where('deletedAt', 'is', null).execute();
    },

    /** GDPR: remove everything that identifies the person, keep the row so old content stays consistent. */
    async anonymize(id: string, now: string): Promise<void> {
      await db
        .updateTable('users')
        .set({
          name: 'Deleted user',
          nameLower: '',
          nameBn: null,
          bio: '',
          city: null,
          district: null,
          area: null,
          speaks: null,
          avatarUrl: null,
          coverUrl: null,
          phoneHash: `deleted:${id}`,
          status: 'deleted',
          deletedAt: now,
          updatedAt: now,
        })
        .where('id', '=', id)
        .execute();
    },
  };
}
