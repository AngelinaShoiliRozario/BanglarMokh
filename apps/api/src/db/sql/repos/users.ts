import { sql, type Insertable, type Kysely, type RawBuilder, type Selectable } from 'kysely';
import { normalizeName } from '../../../lib/text.js';
import { hasWordStartingWith, lowerContains } from '../like.js';
import type { DB, UsersTable } from '../schema.js';

export type UserRow = Selectable<UsersTable>;
export type UserPatch = Partial<Omit<UsersTable, 'id' | 'phoneHash' | 'createdAt'>>;

/** The filters of the People search. */
export interface PeopleFilter {
  /**
   * Each word must start a word of the name (`folded`: lower case, no accents, the same form as the stored name_lower),
   * or be found in the Bangla name (`raw`: only lower-cased, because Bangla signs must stay).
   */
  words: Array<{ folded: string; raw: string }>;
  city?: string;
  /** People who must not be listed: me, and everyone who blocked me or whom I blocked. */
  excludeIds: string[];
}

/** Active people with a name. Used by the list and by the count, so they always agree. */
function peopleConditions(f: PeopleFilter): Array<RawBuilder<boolean>> {
  const parts: Array<RawBuilder<boolean>> = [sql<boolean>`u.status = 'active'`, sql<boolean>`u.name_lower <> ''`];
  if (f.city) parts.push(sql<boolean>`u.city = ${f.city}`);
  if (f.excludeIds.length > 0) parts.push(sql<boolean>`u.id NOT IN (${sql.join(f.excludeIds)})`);
  for (const w of f.words) parts.push(sql<boolean>`(${hasWordStartingWith('u.name_lower', w.folded)} OR ${lowerContains('u.name_bn', w.raw)})`);
  return parts;
}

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
        trade: null,
        skills: '[]',
        languages: '[]',
        openToWork: 0,
        openFrom: null,
        openAudience: 'employers',
        workVisibility: 'friends',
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

    /** The People search: people whose name has a word that starts with each searched word. */
    async search(f: PeopleFilter, limit: number): Promise<UserRow[]> {
      let q = db.selectFrom('users as u').selectAll('u');
      for (const part of peopleConditions(f)) q = q.where(part);
      return q.orderBy('u.nameLower').orderBy('u.id').limit(limit).execute();
    },

    /** How many people match, counted up to `cap`. */
    async searchCount(f: PeopleFilter, cap: number): Promise<number> {
      let inner = db.selectFrom('users as u').select(sql<number>`1`.as('one'));
      for (const part of peopleConditions(f)) inner = inner.where(part);
      const row = await db
        .selectFrom(inner.limit(cap).as('matches'))
        .select((eb) => eb.fn.countAll().as('n'))
        .executeTakeFirst();
      return Number(row?.n ?? 0);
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
    /** Staff only: a tick turned out to be false, so the account is blocked. Every request and every login of this person is refused at once. */
    async suspend(id: string, now: string): Promise<void> {
      await db.updateTable('users').set({ status: 'suspended', updatedAt: now }).where('id', '=', id).where('status', '=', 'active').execute();
    },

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
          trade: null,
          skills: '[]',
          languages: '[]',
          openToWork: 0,
          openFrom: null,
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
