import type { Kysely } from 'kysely';
import type { DB } from '../schema.js';

export function createReportsRepo(db: Kysely<DB>) {
  return {
    /** One report per person per item. A second report from the same person is ignored (stops spam). */
    async insert(row: { id: string; reporterId: string; targetType: string; targetId: string; reason: string; details: string | null; createdAt: string }): Promise<boolean> {
      const res = await db
        .insertInto('reports')
        .values({ ...row, status: 'open' })
        .onConflict((oc) => oc.doNothing())
        .executeTakeFirst();
      return Number(res.numInsertedOrUpdatedRows ?? 0) > 0;
    },

    /** How many different people reported this item, counting only accounts created on or before `accountsCreatedBefore`. */
    async countTrusted(targetType: string, targetId: string, accountsCreatedBefore: string): Promise<number> {
      const row = await db
        .selectFrom('reports')
        .innerJoin('users as r', 'r.id', 'reports.reporterId')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('reports.targetType', '=', targetType)
        .where('reports.targetId', '=', targetId)
        .where('r.createdAt', '<=', accountsCreatedBefore)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    /** How many different people reported this item. */
    async countFor(targetType: string, targetId: string): Promise<number> {
      const row = await db
        .selectFrom('reports')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('targetType', '=', targetType)
        .where('targetId', '=', targetId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
  };
}
