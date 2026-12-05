import type { Insertable, Kysely, Selectable } from 'kysely';
import type { CompaniesTable, DB } from '../schema.js';

export type CompanyRow = Selectable<CompaniesTable>;
export type CompanyPatch = Partial<Pick<CompaniesTable, 'name' | 'city' | 'about' | 'nipc' | 'verifiedAt'>>;

export function createCompaniesRepo(db: Kysely<DB>) {
  return {
    byOwner: (ownerId: string) => db.selectFrom('companies').selectAll().where('ownerId', '=', ownerId).executeTakeFirst(),

    insert: async (row: Insertable<CompaniesTable>) => {
      await db.insertInto('companies').values(row).execute();
    },

    byId: (id: string) => db.selectFrom('companies').selectAll().where('id', '=', id).executeTakeFirst(),

    /** Staff only. There is NO route for this: it is used by `npm run staff:verify-company` (and by tests). */
    async setVerified(id: string, at: string | null): Promise<void> {
      await db.updateTable('companies').set({ verifiedAt: at, updatedAt: at ?? new Date().toISOString() }).where('id', '=', id).execute();
    },

    async update(id: string, patch: CompanyPatch, now: string): Promise<void> {
      await db.updateTable('companies').set({ ...patch, updatedAt: now }).where('id', '=', id).execute();
    },
  };
}
