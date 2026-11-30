import type { Kysely } from 'kysely';
import type { DB } from '../schema.js';

export function createBlocksRepo(db: Kysely<DB>) {
  return {
    async add(blockerId: string, blockedId: string, now: string): Promise<void> {
      await db
        .insertInto('blocks')
        .values({ blockerId, blockedId, createdAt: now })
        .onConflict((oc) => oc.doNothing())
        .execute();
    },
    async remove(blockerId: string, blockedId: string): Promise<void> {
      await db.deleteFrom('blocks').where('blockerId', '=', blockerId).where('blockedId', '=', blockedId).execute();
    },
    /** Is there a block in EITHER direction? */
    async between(a: string, b: string): Promise<boolean> {
      const row = await db
        .selectFrom('blocks')
        .select('blockerId')
        .where((eb) =>
          eb.or([
            eb.and([eb('blockerId', '=', a), eb('blockedId', '=', b)]),
            eb.and([eb('blockerId', '=', b), eb('blockedId', '=', a)]),
          ]),
        )
        .limit(1)
        .executeTakeFirst();
      return !!row;
    },
    async blockedBy(blockerId: string, blockedId: string): Promise<boolean> {
      const row = await db
        .selectFrom('blocks')
        .select('blockerId')
        .where('blockerId', '=', blockerId)
        .where('blockedId', '=', blockedId)
        .executeTakeFirst();
      return !!row;
    },
    /** Everyone this user blocked OR who blocked this user. */
    async hiddenIds(userId: string): Promise<string[]> {
      const rows = await db
        .selectFrom('blocks')
        .select(['blockerId', 'blockedId'])
        .where((eb) => eb.or([eb('blockerId', '=', userId), eb('blockedId', '=', userId)]))
        .execute();
      return [...new Set(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)))];
    },
    async listBlocked(userId: string): Promise<string[]> {
      const rows = await db.selectFrom('blocks').select('blockedId').where('blockerId', '=', userId).orderBy('createdAt', 'desc').execute();
      return rows.map((r) => r.blockedId);
    },
  };
}
