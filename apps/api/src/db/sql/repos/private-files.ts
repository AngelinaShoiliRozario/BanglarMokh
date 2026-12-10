import type { Kysely, Selectable } from 'kysely';
import type { DB, PrivateFilesTable } from '../schema.js';

export type PrivateFileRow = Selectable<PrivateFilesTable>;

/**
 * The list of locked files. The bytes are not here: they live in the private folder, encrypted.
 * Every read that comes from a person (not from the staff screen or the cleaner) names the owner, so one person
 * can never read the row of another.
 */
export function createPrivateFilesRepo(db: Kysely<DB>) {
  return {
    async insert(row: PrivateFileRow): Promise<void> {
      await db.insertInto('privateFiles').values(row).execute();
    },
    byId: (id: string) => db.selectFrom('privateFiles').selectAll().where('id', '=', id).executeTakeFirst(),
    /** A file of this owner. Another person's file looks the same as "no such file". */
    ofOwner: (id: string, ownerId: string) => db.selectFrom('privateFiles').selectAll().where('id', '=', id).where('ownerId', '=', ownerId).executeTakeFirst(),
    /** How many files this person saved since the given time (the daily limit). */
    async countSince(ownerId: string, since: string): Promise<number> {
      const r = await db.selectFrom('privateFiles').select((eb) => eb.fn.countAll().as('n')).where('ownerId', '=', ownerId).where('createdAt', '>=', since).executeTakeFirst();
      return Number(r?.n ?? 0);
    },
    /** Attach a file to a paper or a check. It only works once, and only for the owner of the file and the right box. */
    async claim(id: string, ownerId: string, purpose: 'vault' | 'check', at: string): Promise<boolean> {
      const r = await db
        .updateTable('privateFiles')
        .set({ claimedAt: at })
        .where('id', '=', id)
        .where('ownerId', '=', ownerId)
        .where('purpose', '=', purpose)
        .where('claimedAt', 'is', null)
        .executeTakeFirst();
      return Number(r.numUpdatedRows) > 0;
    },
    /** Let go of a file (for example when the paper is removed and the file is not used anywhere else). */
    async unclaim(id: string): Promise<void> {
      await db.updateTable('privateFiles').set({ claimedAt: null }).where('id', '=', id).execute();
    },
    /** Check-box files get a day on which they must be deleted. */
    async setDeleteAfter(ids: string[], at: string): Promise<void> {
      if (ids.length === 0) return;
      await db.updateTable('privateFiles').set({ deleteAfter: at }).where('id', 'in', ids).where('purpose', '=', 'check').execute();
    },
    async remove(id: string): Promise<void> {
      await db.deleteFrom('privateFiles').where('id', '=', id).execute();
    },
    /** Remove the record only if nobody attached the file in the meantime. Returns false when it was attached just now. */
    async removeIfUnclaimed(id: string): Promise<boolean> {
      const r = await db.deleteFrom('privateFiles').where('id', '=', id).where('claimedAt', 'is', null).executeTakeFirst();
      return Number(r.numDeletedRows) > 0;
    },
    /** Files nobody attached to anything, older than the cutoff. */
    unclaimedBefore: (cutoff: string, max: number) =>
      db.selectFrom('privateFiles').selectAll().where('claimedAt', 'is', null).where('createdAt', '<', cutoff).orderBy('createdAt').limit(max).execute(),
    /** Check-box files whose time is over. */
    dueForDeletion: (now: string, max: number) =>
      db.selectFrom('privateFiles').selectAll().where('deleteAfter', 'is not', null).where('deleteAfter', '<=', now).orderBy('deleteAfter').limit(max).execute(),
    /** Every file of one person (used when the account is closed). */
    allOf: (ownerId: string) => db.selectFrom('privateFiles').selectAll().where('ownerId', '=', ownerId).execute(),
    /** GDPR erasure: the records of every file of this person. The key of each file lives only in its record, so the file can no longer be read even if its bytes remain. */
    async eraseOwner(ownerId: string): Promise<void> {
      await db.deleteFrom('privateFiles').where('ownerId', '=', ownerId).execute();
    },
  };
}
