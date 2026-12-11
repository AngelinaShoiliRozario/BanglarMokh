import type { Kysely, Selectable } from 'kysely';
import type { DB, StaffUsersTable } from '../schema.js';

export type StaffRow = Selectable<StaffUsersTable>;

/** The people of the team who check papers: their accounts, their sessions and the log of what they looked at. */
export function createStaffRepo(db: Kysely<DB>) {
  return {
    users: {
      byUsername: (username: string) => db.selectFrom('staffUsers').selectAll().where('username', '=', username).executeTakeFirst(),
      byId: (id: string) => db.selectFrom('staffUsers').selectAll().where('id', '=', id).executeTakeFirst(),
      list: () => db.selectFrom('staffUsers').selectAll().orderBy('createdAt').execute(),
      async insert(row: StaffRow): Promise<void> {
        await db.insertInto('staffUsers').values(row).execute();
      },
      /** Turn an account off (or on again). All its sessions end at once. */
      async setDisabled(id: string, at: string | null): Promise<void> {
        await db.updateTable('staffUsers').set({ disabledAt: at }).where('id', '=', id).execute();
        if (at) await db.deleteFrom('staffSessions').where('staffId', '=', id).execute();
      },
      async setCredentials(id: string, passwordHash: string, totpSealed: string): Promise<void> {
        await db.updateTable('staffUsers').set({ passwordHash, totpSealed, failedLogins: 0, lockedUntil: null }).where('id', '=', id).execute();
        await db.deleteFrom('staffSessions').where('staffId', '=', id).execute();
      },
      /** A wrong password or code. The counter and the lock are written in one step. */
      async recordFailure(id: string, failed: number, lockedUntil: string | null): Promise<void> {
        await db.updateTable('staffUsers').set({ failedLogins: failed, lockedUntil }).where('id', '=', id).execute();
      },
      /**
       * A good login. The step of the authenticator code is written only if it is newer than the last one used, in the same
       * statement, so one code cannot open two sessions. Returns false when the code was already used.
       */
      async recordSuccess(id: string, at: string, totpStep: number): Promise<boolean> {
        const r = await db
          .updateTable('staffUsers')
          .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: at, lastTotpStep: totpStep })
          .where('id', '=', id)
          .where((eb) => eb.or([eb('lastTotpStep', 'is', null), eb('lastTotpStep', '<', totpStep)]))
          .executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
    },

    sessions: {
      async insert(row: { id: string; staffId: string; tokenHash: string; createdAt: string; expiresAt: string }): Promise<void> {
        await db.insertInto('staffSessions').values(row).execute();
      },
      /** The session and its person, only when the session is still alive and the account is on. */
      async alive(tokenHash: string, now: string) {
        return db
          .selectFrom('staffSessions')
          .innerJoin('staffUsers', 'staffUsers.id', 'staffSessions.staffId')
          .select(['staffSessions.id as sessionId', 'staffUsers.id as staffId', 'staffUsers.username', 'staffUsers.role'])
          .where('staffSessions.tokenHash', '=', tokenHash)
          .where('staffSessions.expiresAt', '>', now)
          .where('staffUsers.disabledAt', 'is', null)
          .executeTakeFirst();
      },
      async remove(id: string): Promise<void> {
        await db.deleteFrom('staffSessions').where('id', '=', id).execute();
      },
      async purgeExpired(now: string): Promise<number> {
        const r = await db.deleteFrom('staffSessions').where('expiresAt', '<=', now).executeTakeFirst();
        return Number(r.numDeletedRows);
      },
    },

    audit: {
      async insert(row: { id: string; staffId: string; action: string; subjectType: string; subjectId: string; createdAt: string }): Promise<void> {
        await db.insertInto('staffAudit').values(row).execute();
      },
      recent: (max: number) => db.selectFrom('staffAudit').selectAll().orderBy('createdAt', 'desc').orderBy('id', 'desc').limit(max).execute(),
    },
  };
}
