import type { Kysely, Selectable } from 'kysely';
import type { DB, VerificationsTable } from '../schema.js';

export type VerificationRow = Selectable<VerificationsTable>;

/** Level 2 (ID) and level 3 (Work-ready). One row for each person and level. */
export function createVerificationRepo(db: Kysely<DB>) {
  return {
    forUser: (userId: string): Promise<VerificationRow[]> => db.selectFrom('verifications').selectAll().where('userId', '=', userId).execute(),
    get: (userId: string, level: string) => db.selectFrom('verifications').selectAll().where('userId', '=', userId).where('level', '=', level).executeTakeFirst(),
    byId: (id: string) => db.selectFrom('verifications').selectAll().where('id', '=', id).executeTakeFirst(),
    /** A new request replaces the earlier row of the same level. Call it inside a transaction. */
    async replace(row: VerificationRow): Promise<void> {
      await db.deleteFrom('verifications').where('userId', '=', row.userId).where('level', '=', row.level).execute();
      await db.insertInto('verifications').values(row).execute();
    },
    /** The checker's list: oldest first, with the name of the person. */
    queue: (max: number) =>
      db
        .selectFrom('verifications as v')
        .innerJoin('users as u', 'u.id', 'v.userId')
        .select(['v.id', 'v.level', 'v.submittedAt', 'v.numberHash', 'v.userId', 'u.name as userName'])
        .where('v.status', '=', 'pending')
        .orderBy('v.submittedAt')
        .orderBy('v.id')
        .limit(max)
        .execute(),
    /** Accept or refuse. It works only on a request that is still waiting. */
    async decide(id: string, patch: { status: 'approved' | 'rejected'; decidedAt: string; decidedBy: string; expiresAt: string | null; note: string }): Promise<boolean> {
      const r = await db
        .updateTable('verifications')
        .set({ ...patch, updatedAt: patch.decidedAt })
        .where('id', '=', id)
        .where('status', '=', 'pending')
        .executeTakeFirst();
      return Number(r.numUpdatedRows) > 0;
    },
    /** Take a tick back (false papers) or let it run out. */
    async setStatus(id: string, status: 'revoked' | 'expired', note: string, at: string): Promise<boolean> {
      const r = await db.updateTable('verifications').set({ status, note, updatedAt: at }).where('id', '=', id).where('status', '=', 'approved').executeTakeFirst();
      return Number(r.numUpdatedRows) > 0;
    },
    /** Other people whose ID check has the same keyed number hash. */
    async sameNumberElsewhere(numberHash: string, exceptUserId: string): Promise<number> {
      const r = await db
        .selectFrom('verifications')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('numberHash', '=', numberHash)
        .where('userId', '!=', exceptUserId)
        .where('status', 'in', ['pending', 'approved'])
        .executeTakeFirst();
      return Number(r?.n ?? 0);
    },
    /** Checks whose end date has passed become "expired". Returns who to tell. */
    async expireDue(now: string): Promise<Array<{ userId: string; level: string }>> {
      const due = await db.selectFrom('verifications').select(['id', 'userId', 'level']).where('status', '=', 'approved').where('expiresAt', 'is not', null).where('expiresAt', '<=', now).execute();
      if (due.length === 0) return [];
      await db.updateTable('verifications').set({ status: 'expired', updatedAt: now }).where('id', 'in', due.map((d) => d.id)).execute();
      return due.map((d) => ({ userId: d.userId, level: d.level }));
    },
    /** Work-ready checks that end within the window (for the 90 day reminder). */
    endingBetween: (from: string, to: string) =>
      db.selectFrom('verifications').select(['id', 'userId', 'expiresAt']).where('level', '=', 'work_ready').where('status', '=', 'approved').where('expiresAt', '>', from).where('expiresAt', '<=', to).execute(),
  };
}
