import type { Kysely, Selectable } from 'kysely';
import type { CvsTable, DB } from '../schema.js';

export type CvRow = Selectable<CvsTable>;

export function createCvRepo(db: Kysely<DB>) {
  return {
    byUser: (userId: string) => db.selectFrom('cvs').selectAll().where('userId', '=', userId).executeTakeFirst(),

    /** Create the CV, or replace it when the person already has one. */
    async upsert(row: CvRow): Promise<void> {
      await db
        .insertInto('cvs')
        .values(row)
        .onConflict((oc) =>
          oc.column('userId').doUpdateSet({
            fullName: row.fullName,
            phone: row.phone,
            legalStatus: row.legalStatus,
            city: row.city,
            skills: row.skills,
            updatedAt: row.updatedAt,
          }),
        )
        .execute();
    },
  };
}
