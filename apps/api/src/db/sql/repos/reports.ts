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

    /**
     * How many different people reported this item, counting only accounts created on or before `accountsCreatedBefore`.
     * With `reason`, only reports for that reason count (the agency rule counts "fee" reports only).
     */
    async countTrusted(targetType: string, targetId: string, accountsCreatedBefore: string, reason?: string): Promise<number> {
      let q = db
        .selectFrom('reports')
        .innerJoin('users as r', 'r.id', 'reports.reporterId')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('reports.targetType', '=', targetType)
        .where('reports.targetId', '=', targetId)
        .where('r.createdAt', '<=', accountsCreatedBefore);
      // A report that a person of the team looked at and dismissed does not count any more.
      if (reason) q = q.where('reports.reason', '=', reason).where('reports.status', '!=', 'dismissed');
      const row = await q.executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    /** Reports about one item that nobody has looked at yet ("open complaints" of an agency). */
    async countOpen(targetType: string, targetId: string, reason: string): Promise<number> {
      const row = await db
        .selectFrom('reports')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('targetType', '=', targetType)
        .where('targetId', '=', targetId)
        .where('reason', '=', reason)
        .where('status', '=', 'open')
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    /** A person of the team looked at the reports about one item: they are closed (actioned or dismissed). */
    async closeOpen(targetType: string, targetId: string, reason: string, status: 'actioned' | 'dismissed'): Promise<void> {
      await db.updateTable('reports').set({ status }).where('targetType', '=', targetType).where('targetId', '=', targetId).where('reason', '=', reason).where('status', '=', 'open').execute();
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
