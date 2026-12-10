import type { Kysely, Selectable } from 'kysely';
import type { DB, VerificationsTable } from '../schema.js';

export type VerificationRow = Selectable<VerificationsTable>;

/**
 * The row that shows how a level stands now. A tick that is good counts even while a newer request waits (a renewal), so
 * nobody loses a tick only because they sent the new permit early. Otherwise a waiting request, otherwise the newest row.
 */
function effectiveRow(rows: VerificationRow[], level: string, now: string): VerificationRow | undefined {
  const mine = rows.filter((r) => r.level === level);
  const good = mine.find((r) => r.status === 'approved' && (r.expiresAt === null || r.expiresAt > now));
  if (good) return good;
  const waiting = mine.find((r) => r.status === 'pending');
  if (waiting) return waiting;
  return [...mine].sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : a.submittedAt > b.submittedAt ? -1 : a.id < b.id ? 1 : -1))[0];
}

/** Level 2 (ID) and level 3 (Work-ready). A person can have a good row and a waiting renewal of the same level at once. */
export function createVerificationRepo(db: Kysely<DB>) {
  const levels = ['id', 'work_ready'] as const;
  return {
    /** One row for each level: the one that shows how that level stands now. */
    async forUser(userId: string, now: string = new Date().toISOString()): Promise<VerificationRow[]> {
      const rows = await db.selectFrom('verifications').selectAll().where('userId', '=', userId).execute();
      return levels.flatMap((l) => {
        const r = effectiveRow(rows, l, now);
        return r ? [r] : [];
      });
    },
    async get(userId: string, level: string, now: string = new Date().toISOString()): Promise<VerificationRow | undefined> {
      return effectiveRow(await db.selectFrom('verifications').selectAll().where('userId', '=', userId).where('level', '=', level).execute(), level, now);
    },
    /** Every row of one level (a good one and a waiting one can both exist). */
    ofLevel: (userId: string, level: string): Promise<VerificationRow[]> => db.selectFrom('verifications').selectAll().where('userId', '=', userId).where('level', '=', level).execute(),
    /** The levels that have a request waiting for a checker. */
    async pendingLevels(userId: string): Promise<string[]> {
      return (await db.selectFrom('verifications').select('level').where('userId', '=', userId).where('status', '=', 'pending').execute()).map((r) => r.level);
    },
    byId: (id: string) => db.selectFrom('verifications').selectAll().where('id', '=', id).executeTakeFirst(),
    /** GDPR erasure: the checks of this person (the last 3 characters and the keyed hash of the paper number go with them). */
    async eraseUser(userId: string): Promise<void> {
      await db.deleteFrom('verifications').where('userId', '=', userId).execute();
    },
    /**
     * A new request. Old refused or run-out rows of the same level are cleaned away. A good row stays (it is a renewal) until the
     * new request is accepted. Call it inside a transaction.
     */
    async submit(row: VerificationRow): Promise<void> {
      await db.deleteFrom('verifications').where('userId', '=', row.userId).where('level', '=', row.level).where('status', 'in', ['rejected', 'expired']).execute();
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
    /** Accept or refuse. It works only on a request that is still waiting. An accepted request takes the place of the older rows of its level. */
    async decide(id: string, patch: { status: 'approved' | 'rejected'; decidedAt: string; decidedBy: string; expiresAt: string | null; note: string }): Promise<boolean> {
      const row = await db.selectFrom('verifications').select(['userId', 'level']).where('id', '=', id).where('status', '=', 'pending').executeTakeFirst();
      if (!row) return false;
      const r = await db
        .updateTable('verifications')
        .set({ ...patch, updatedAt: patch.decidedAt })
        .where('id', '=', id)
        .where('status', '=', 'pending')
        .executeTakeFirst();
      const changed = Number(r.numUpdatedRows) > 0;
      if (changed && patch.status === 'approved') {
        await db.deleteFrom('verifications').where('userId', '=', row.userId).where('level', '=', row.level).where('id', '!=', id).execute();
      }
      return changed;
    },
    /** Take a tick back (false papers) or let it run out. */
    async setStatus(id: string, status: 'revoked' | 'expired', note: string, at: string): Promise<boolean> {
      const r = await db.updateTable('verifications').set({ status, note, updatedAt: at }).where('id', '=', id).where('status', '=', 'approved').executeTakeFirst();
      return Number(r.numUpdatedRows) > 0;
    },
    /** A tick was taken back: every request of that person that still waits is closed (nobody can approve it by mistake). Returns the rows closed. */
    async closeWaiting(userId: string, note: string, at: string): Promise<Array<{ id: string; selfieFileId: string | null; idFileId: string | null }>> {
      const rows = await db.selectFrom('verifications').select(['id', 'selfieFileId', 'idFileId']).where('userId', '=', userId).where('status', '=', 'pending').execute();
      if (rows.length === 0) return [];
      await db.updateTable('verifications').set({ status: 'rejected', note, decidedAt: at, updatedAt: at }).where('id', 'in', rows.map((x) => x.id)).execute();
      return rows;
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
    /** Checks whose end date has passed become "expired". Returns what ran out (to tell the person). Each row is taken one by one, so two servers never both report the same one. */
    async expireDue(now: string): Promise<Array<{ id: string; userId: string; level: string }>> {
      const due = await db.selectFrom('verifications').select(['id', 'userId', 'level']).where('status', '=', 'approved').where('expiresAt', 'is not', null).where('expiresAt', '<=', now).execute();
      const taken: typeof due = [];
      for (const d of due) {
        const r = await db.updateTable('verifications').set({ status: 'expired', updatedAt: now }).where('id', '=', d.id).where('status', '=', 'approved').executeTakeFirst();
        if (Number(r.numUpdatedRows) > 0) taken.push(d);
      }
      return taken;
    },
    /** Good ticks that end within the window and were not reminded yet (the 90 day reminder is sent once). */
    endingBetween: (from: string, to: string, level: string = 'work_ready') =>
      db
        .selectFrom('verifications')
        .select(['id', 'userId', 'expiresAt'])
        .where('level', '=', level)
        .where('status', '=', 'approved')
        .where('remindedAt', 'is', null)
        .where('expiresAt', '>', from)
        .where('expiresAt', '<=', to)
        .execute(),
    /** Take the reminder for this tick. Only one caller gets "true", so the message is sent once. */
    async claimReminder(id: string, at: string): Promise<boolean> {
      const r = await db.updateTable('verifications').set({ remindedAt: at }).where('id', '=', id).where('remindedAt', 'is', null).executeTakeFirst();
      return Number(r.numUpdatedRows) > 0;
    },
  };
}
