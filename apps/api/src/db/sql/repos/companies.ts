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

    /** company | agency. Changing the kind changes the checklist, so the caller works out "verified" again. */
    async setKind(id: string, kind: 'company' | 'agency', now: string): Promise<void> {
      await db.updateTable('companies').set({ kind, updatedAt: now }).where('id', '=', id).execute();
    },

    /** Staff only (through the review of fee reports). A suspended company cannot ask for papers and is not shown as verified. */
    async setSuspended(id: string, at: string | null, now: string): Promise<void> {
      await db.updateTable('companies').set({ suspendedAt: at, updatedAt: now }).where('id', '=', id).execute();
    },

    /** How many OTHER companies gave the same tax number (a warning for the checker). */
    async sameNipcElsewhere(nipc: string, exceptId: string): Promise<number> {
      const r = await db.selectFrom('companies').select((eb) => eb.fn.countAll().as('n')).where('nipc', '=', nipc).where('id', '!=', exceptId).executeTakeFirst();
      return Number(r?.n ?? 0);
    },

    /** Companies that wait for a person to review them. */
    suspended: (max: number) => db.selectFrom('companies').selectAll().where('suspendedAt', 'is not', null).orderBy('suspendedAt').limit(max).execute(),

    async update(id: string, patch: CompanyPatch, now: string): Promise<void> {
      await db.updateTable('companies').set({ ...patch, updatedAt: now }).where('id', '=', id).execute();
    },
  };
}
