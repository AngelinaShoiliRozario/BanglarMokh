import type { Insertable, Kysely } from 'kysely';
import type { DB, OtpChallengesTable, SessionsTable } from '../schema.js';

export function createAuthRepo(db: Kysely<DB>) {
  return {
    otp: {
      insert: async (row: Insertable<OtpChallengesTable>) => {
        await db.insertInto('otpChallenges').values(row).execute();
      },
      byId: (id: string) => db.selectFrom('otpChallenges').selectAll().where('id', '=', id).executeTakeFirst(),
      /** Atomic +1, returns the new number of tries. */
      async addAttempt(id: string): Promise<number> {
        const row = await db
          .updateTable('otpChallenges')
          .set((eb) => ({ attempts: eb('attempts', '+', 1) }))
          .where('id', '=', id)
          .returning('attempts')
          .executeTakeFirst();
        return row?.attempts ?? 99;
      },
      /** true only for the first caller, so one code can never be used twice. */
      async consume(id: string, at: string): Promise<boolean> {
        const res = await db
          .updateTable('otpChallenges')
          .set({ consumedAt: at })
          .where('id', '=', id)
          .where('consumedAt', 'is', null)
          .executeTakeFirst();
        return Number(res.numUpdatedRows) > 0;
      },
      async countSince(phoneHash: string, since: string): Promise<number> {
        const row = await db
          .selectFrom('otpChallenges')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('phoneHash', '=', phoneHash)
          .where('createdAt', '>=', since)
          .executeTakeFirst();
        return Number(row?.n ?? 0);
      },
      /** How many login codes were made by everybody since this time (for the daily SMS limit). */
      async countAllSince(since: string): Promise<number> {
        const row = await db
          .selectFrom('otpChallenges')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('createdAt', '>=', since)
          .executeTakeFirst();
        return Number(row?.n ?? 0);
      },
      /** Forget a code that was never sent (the SMS company failed), so it counts against nobody. */
      async remove(id: string): Promise<void> {
        await db.deleteFrom('otpChallenges').where('id', '=', id).execute();
      },
      async lastCreatedAt(phoneHash: string): Promise<string | undefined> {
        const row = await db
          .selectFrom('otpChallenges')
          .select('createdAt')
          .where('phoneHash', '=', phoneHash)
          .orderBy('createdAt', 'desc')
          .limit(1)
          .executeTakeFirst();
        return row?.createdAt;
      },
      async purgeOlderThan(iso: string): Promise<void> {
        await db.deleteFrom('otpChallenges').where('createdAt', '<', iso).execute();
      },
    },

    sessions: {
      insert: async (row: Insertable<SessionsTable>) => {
        await db.insertInto('sessions').values(row).execute();
      },
      byTokenHash: (hash: string) => db.selectFrom('sessions').selectAll().where('tokenHash', '=', hash).executeTakeFirst(),
      /** true only for the first caller. A second caller means the token was used twice (theft?). */
      async revoke(id: string, at: string): Promise<boolean> {
        const res = await db
          .updateTable('sessions')
          .set({ revokedAt: at })
          .where('id', '=', id)
          .where('revokedAt', 'is', null)
          .executeTakeFirst();
        return Number(res.numUpdatedRows) > 0;
      },
      async revokeFamily(familyId: string, at: string): Promise<void> {
        await db.updateTable('sessions').set({ revokedAt: at }).where('familyId', '=', familyId).where('revokedAt', 'is', null).execute();
      },
      async revokeAllForUser(userId: string, at: string): Promise<void> {
        await db.updateTable('sessions').set({ revokedAt: at }).where('userId', '=', userId).where('revokedAt', 'is', null).execute();
      },
      async purgeExpired(iso: string): Promise<void> {
        await db.deleteFrom('sessions').where('expiresAt', '<', iso).execute();
      },
    },
  };
}
