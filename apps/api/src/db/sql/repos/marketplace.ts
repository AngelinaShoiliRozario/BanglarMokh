import type { Kysely } from 'kysely';
import type { DB } from '../schema.js';

/** Work that touches several marketplace tables at once. */
export function createMarketplaceRepo(db: Kysely<DB>) {
  return {
    /**
     * GDPR erasure: remove everything this person did in the Jobs and Services portals.
     * Their company (with its jobs, applications, questions and view marks) and their services (with bookings) are deleted.
     */
    async eraseUser(userId: string): Promise<void> {
      await db.deleteFrom('cvs').where('userId', '=', userId).execute();
      await db.deleteFrom('companies').where('ownerId', '=', userId).execute();
      await db.deleteFrom('services').where('ownerId', '=', userId).execute();
      await db.deleteFrom('jobApplications').where('applicantId', '=', userId).execute();
      await db.deleteFrom('jobQuestions').where('authorId', '=', userId).execute();
      await db.deleteFrom('jobViews').where('userId', '=', userId).execute();
      await db.deleteFrom('bookings').where((eb) => eb.or([eb('customerId', '=', userId), eb('providerId', '=', userId)])).execute();
    },
  };
}
