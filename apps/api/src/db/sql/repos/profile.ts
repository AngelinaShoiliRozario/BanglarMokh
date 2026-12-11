import { sql, type Kysely, type Selectable } from 'kysely';
import type { CvLinksTable, DB, TrainingsTable, WorkHistoryTable } from '../schema.js';

export type WorkRow = Selectable<WorkHistoryTable>;
export type TrainingRow = Selectable<TrainingsTable>;
export type CvLinkRow = Selectable<CvLinksTable>;

export type WorkValues = Pick<WorkRow, 'title' | 'employer' | 'city' | 'startMonth' | 'endMonth'>;
export type TrainingValues = Pick<TrainingRow, 'kind' | 'title' | 'issuer' | 'year' | 'validUntil'>;

/** Work history, training, private CV links and the QR code page. Every query is limited to ONE person's rows. */
export function createProfileRepo(db: Kysely<DB>) {
  return {
    work: {
      list: (userId: string): Promise<WorkRow[]> => db.selectFrom('workHistory').selectAll().where('userId', '=', userId).execute(),
      async count(userId: string): Promise<number> {
        const r = await db.selectFrom('workHistory').select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).executeTakeFirst();
        return Number(r?.n ?? 0);
      },
      async insert(row: WorkRow): Promise<void> {
        await db.insertInto('workHistory').values(row).execute();
      },
      /** Changing the job text removes an employer's confirmation: the employer confirmed what was written, not the new text. */
      async update(id: string, userId: string, v: WorkValues, now: string): Promise<boolean> {
        const r = await db
          .updateTable('workHistory')
          .set({ ...v, confirmedAt: null, updatedAt: now })
          .where('id', '=', id)
          .where('userId', '=', userId)
          .executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
      /** A person who worked there confirmed the job (or the confirmation was taken away: at = null). */
      async setConfirmed(id: string, at: string | null): Promise<void> {
        await db.updateTable('workHistory').set({ confirmedAt: at }).where('id', '=', id).execute();
      },
      async remove(id: string, userId: string): Promise<boolean> {
        const r = await db.deleteFrom('workHistory').where('id', '=', id).where('userId', '=', userId).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
    },

    trainings: {
      list: (userId: string): Promise<TrainingRow[]> => db.selectFrom('trainings').selectAll().where('userId', '=', userId).execute(),
      async count(userId: string): Promise<number> {
        const r = await db.selectFrom('trainings').select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).executeTakeFirst();
        return Number(r?.n ?? 0);
      },
      async insert(row: TrainingRow): Promise<void> {
        await db.insertInto('trainings').values(row).execute();
      },
      async update(id: string, userId: string, v: TrainingValues, now: string): Promise<boolean> {
        const r = await db.updateTable('trainings').set({ ...v, updatedAt: now }).where('id', '=', id).where('userId', '=', userId).executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
      async remove(id: string, userId: string): Promise<boolean> {
        const r = await db.deleteFrom('trainings').where('id', '=', id).where('userId', '=', userId).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
    },

    cvLinks: {
      async insert(row: CvLinkRow): Promise<void> {
        await db.insertInto('cvLinks').values(row).execute();
      },
      listOf: (userId: string, limit: number): Promise<CvLinkRow[]> =>
        db.selectFrom('cvLinks').selectAll().where('userId', '=', userId).orderBy('createdAt', 'desc').orderBy('id', 'desc').limit(limit).execute(),
      byTokenHash: (tokenHash: string) => db.selectFrom('cvLinks').selectAll().where('tokenHash', '=', tokenHash).executeTakeFirst(),
      /** Links that still work: not stopped and not past their end date. */
      async countActive(userId: string, now: string): Promise<number> {
        const r = await db
          .selectFrom('cvLinks')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('userId', '=', userId)
          .where('stoppedAt', 'is', null)
          .where('expiresAt', '>', now)
          .executeTakeFirst();
        return Number(r?.n ?? 0);
      },
      /** One more open. Atomic, so two phones opening at once are both counted. No address is saved. */
      async addOpen(id: string): Promise<void> {
        await db.updateTable('cvLinks').set({ opens: sql<number>`opens + 1` }).where('id', '=', id).execute();
      },
      /** "Stop sharing". Only my own link, and only once. */
      async stop(id: string, userId: string, now: string): Promise<boolean> {
        const r = await db.updateTable('cvLinks').set({ stoppedAt: now }).where('id', '=', id).where('userId', '=', userId).where('stoppedAt', 'is', null).executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
    },

    trust: {
      codeOf: async (userId: string): Promise<string | undefined> => (await db.selectFrom('trustPages').select('code').where('userId', '=', userId).executeTakeFirst())?.code,
      userOfCode: async (code: string): Promise<string | undefined> => (await db.selectFrom('trustPages').select('userId').where('code', '=', code).executeTakeFirst())?.userId,
      /** First code for a person. Two quick calls make one row; the other call reads it. */
      async create(userId: string, code: string, now: string): Promise<void> {
        await db.insertInto('trustPages').values({ userId, code, createdAt: now }).onConflict((oc) => oc.column('userId').doNothing()).execute();
      },
      /** A new code: the old QR codes on printed or sent CVs stop working. */
      async replace(userId: string, code: string, now: string): Promise<void> {
        await db
          .insertInto('trustPages')
          .values({ userId, code, createdAt: now })
          .onConflict((oc) => oc.column('userId').doUpdateSet({ code, createdAt: now }))
          .execute();
      },
    },

    /** GDPR erasure: the work card, the CV links and the QR code of this person. */
    async eraseUser(userId: string): Promise<void> {
      await db.deleteFrom('cvLinks').where('userId', '=', userId).execute();
      await db.deleteFrom('trustPages').where('userId', '=', userId).execute();
      await db.deleteFrom('trainings').where('userId', '=', userId).execute();
      await db.deleteFrom('workHistory').where('userId', '=', userId).execute();
    },
  };
}
