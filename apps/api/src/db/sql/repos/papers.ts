import type { Kysely, Selectable } from 'kysely';
import type { DB, DocumentRequestsTable, DocumentSharesTable, DocumentsTable } from '../schema.js';

export type DocumentRow = Selectable<DocumentsTable>;
export type RequestRow = Selectable<DocumentRequestsTable>;
export type ShareRow = Selectable<DocumentSharesTable>;
export type DocumentPatch = Partial<Pick<DocumentRow, 'status' | 'fileId' | 'numberSealed' | 'numberHash' | 'last3' | 'validUntil' | 'checkedAt' | 'checkedBy'>>;

const countOf = (r: { n: unknown } | undefined): number => Number(r?.n ?? 0);

/**
 * The inbox of a worker, one row for each request, with the company and the job it is about.
 * (Defined inside createPapersRepo below, because it needs the database handle.)
 */

/**
 * The papers a person keeps (the vault), the requests from companies, each yes of the person, and each look of a company.
 * Reads that come from a person always name that person, so nobody can read the row of somebody else.
 */
export function createPapersRepo(db: Kysely<DB>) {
  const workerRequests = () =>
    db
      .selectFrom('documentRequests as r')
      .innerJoin('companies as c', 'c.id', 'r.companyId')
      .innerJoin('jobs as j', 'j.id', 'r.jobId')
      .select(['r.id', 'r.kinds', 'r.status', 'r.createdAt', 'r.answeredAt', 'r.jobId', 'r.companyId', 'c.name as companyName', 'c.verifiedAt as companyVerifiedAt', 'j.title as jobTitle']);

  return {
    /** GDPR erasure: every paper of this person, every request that asked for them, and every share and look that came with them. */
    async eraseUser(userId: string): Promise<void> {
      await db.deleteFrom('documentRequests').where('workerId', '=', userId).execute();
      await db.deleteFrom('documents').where('userId', '=', userId).execute();
    },
    documents: {
      list: (userId: string): Promise<DocumentRow[]> => db.selectFrom('documents').selectAll().where('userId', '=', userId).orderBy('createdAt').orderBy('id').execute(),
      byId: (id: string) => db.selectFrom('documents').selectAll().where('id', '=', id).executeTakeFirst(),
      ofUser: (id: string, userId: string) => db.selectFrom('documents').selectAll().where('id', '=', id).where('userId', '=', userId).executeTakeFirst(),
      byIds: (ids: string[]): Promise<DocumentRow[]> => (ids.length ? db.selectFrom('documents').selectAll().where('id', 'in', ids).execute() : Promise.resolve([])),
      byKind: (userId: string, kind: string) => db.selectFrom('documents').selectAll().where('userId', '=', userId).where('kind', '=', kind).executeTakeFirst(),
      async count(userId: string): Promise<number> {
        return countOf(await db.selectFrom('documents').select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).executeTakeFirst());
      },
      async insert(row: DocumentRow): Promise<void> {
        await db.insertInto('documents').values(row).execute();
      },
      async update(id: string, userId: string, patch: DocumentPatch, now: string): Promise<boolean> {
        const r = await db.updateTable('documents').set({ ...patch, updatedAt: now }).where('id', '=', id).where('userId', '=', userId).executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
      async remove(id: string, userId: string): Promise<boolean> {
        const r = await db.deleteFrom('documents').where('id', '=', id).where('userId', '=', userId).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
      /** A person of the team saw these papers: they get the date and the name of the checker. */
      async markChecked(userId: string, kinds: string[], by: string, at: string): Promise<void> {
        if (kinds.length === 0) return;
        await db.updateTable('documents').set({ status: 'checked', checkedAt: at, checkedBy: by, updatedAt: at }).where('userId', '=', userId).where('kind', 'in', kinds).execute();
      },
      /** The check was taken back: the papers go back to "added". */
      async markUnchecked(userId: string, kinds: string[], status: 'added' | 'rejected' | 'expired', at: string): Promise<void> {
        if (kinds.length === 0) return;
        await db.updateTable('documents').set({ status, checkedAt: null, checkedBy: null, updatedAt: at }).where('userId', '=', userId).where('kind', 'in', kinds).execute();
      },
      /** How many OTHER people keep a paper with the same number (a keyed hash is compared, never the number). */
      async sameNumberElsewhere(kind: string, numberHash: string, exceptUserId: string): Promise<number> {
        return countOf(
          await db.selectFrom('documents').select((eb) => eb.fn.countAll().as('n')).where('kind', '=', kind).where('numberHash', '=', numberHash).where('userId', '!=', exceptUserId).executeTakeFirst(),
        );
      },
      /** Checked papers whose last day has passed become "expired". Returns the people who must be told. */
      async expireDue(today: string, now: string): Promise<Array<{ userId: string; kind: string }>> {
        const due = await db
          .selectFrom('documents')
          .select(['id', 'userId', 'kind'])
          .where('status', '=', 'checked')
          .where('validUntil', 'is not', null)
          .where('validUntil', '<', today)
          .execute();
        if (due.length === 0) return [];
        await db.updateTable('documents').set({ status: 'expired', updatedAt: now }).where('id', 'in', due.map((d) => d.id)).execute();
        return due.map((d) => ({ userId: d.userId, kind: d.kind }));
      },
    },

    requests: {
      async insert(row: RequestRow): Promise<void> {
        await db.insertInto('documentRequests').values(row).execute();
      },
      byId: (id: string) => db.selectFrom('documentRequests').selectAll().where('id', '=', id).executeTakeFirst(),
      /** The inbox of the worker, newest first, with the company and the job. */
      forWorker: (workerId: string, max: number) => workerRequests().where('r.workerId', '=', workerId).orderBy('r.createdAt', 'desc').orderBy('r.id', 'desc').limit(max).execute(),
      /** One request of this worker (another person's request looks like "no such request"). */
      ofWorker: (id: string, workerId: string) => workerRequests().where('r.id', '=', id).where('r.workerId', '=', workerId).executeTakeFirst(),
      /** What a company sent, newest first, with the name of the worker. */
      forCompany: (companyId: string, max: number) =>
        db
          .selectFrom('documentRequests as r')
          .innerJoin('users as u', 'u.id', 'r.workerId')
          .innerJoin('jobs as j', 'j.id', 'r.jobId')
          .select(['r.id', 'r.kinds', 'r.status', 'r.createdAt', 'r.jobId', 'r.workerId', 'u.name as workerName', 'j.title as jobTitle'])
          .where('r.companyId', '=', companyId)
          .orderBy('r.createdAt', 'desc')
          .orderBy('r.id', 'desc')
          .limit(max)
          .execute(),
      /** What this worker already did for this job: a question that waits, or papers that are still shared. */
      async stateForJob(workerId: string, jobId: string, now: string): Promise<{ pending: boolean; shared: boolean }> {
        const rows = await db.selectFrom('documentRequests').select(['id', 'status']).where('workerId', '=', workerId).where('jobId', '=', jobId).execute();
        const allowed = rows.filter((r) => r.status === 'allowed').map((r) => r.id);
        const live = allowed.length
          ? await db.selectFrom('documentShares').select('id').where('requestId', 'in', allowed).where('stoppedAt', 'is', null).where('expiresAt', '>', now).limit(1).executeTakeFirst()
          : undefined;
        return { pending: rows.some((r) => r.status === 'pending'), shared: !!live };
      },
      async countSince(companyId: string, since: string): Promise<number> {
        return countOf(await db.selectFrom('documentRequests').select((eb) => eb.fn.countAll().as('n')).where('companyId', '=', companyId).where('createdAt', '>=', since).executeTakeFirst());
      },
      /** Allow or decline. It only works once, and only for the worker the request was sent to. */
      async answer(id: string, workerId: string, status: 'allowed' | 'declined', at: string): Promise<boolean> {
        const r = await db.updateTable('documentRequests').set({ status, answeredAt: at }).where('id', '=', id).where('workerId', '=', workerId).where('status', '=', 'pending').executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
      async withdraw(id: string, companyId: string, at: string): Promise<boolean> {
        const r = await db.updateTable('documentRequests').set({ status: 'withdrawn', answeredAt: at }).where('id', '=', id).where('companyId', '=', companyId).where('status', '=', 'pending').executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
    },

    shares: {
      async insertMany(rows: ShareRow[]): Promise<void> {
        if (rows.length === 0) return;
        await db.insertInto('documentShares').values(rows).execute();
      },
      byId: (id: string) => db.selectFrom('documentShares').selectAll().where('id', '=', id).executeTakeFirst(),
      ofRequests: (requestIds: string[]) =>
        requestIds.length
          ? db
              .selectFrom('documentShares as s')
              .innerJoin('documents as d', 'd.id', 's.documentId')
              .select(['s.id', 's.requestId', 's.showNumber', 's.expiresAt', 's.stoppedAt', 'd.kind'])
              .where('s.requestId', 'in', requestIds)
              .orderBy('s.createdAt')
              .orderBy('s.id')
              .execute()
          : Promise.resolve([]),
      /** "Stop" by the worker: every share of this request ends now. Only the worker the request belongs to can do it. */
      async stopRequest(requestId: string, workerId: string, at: string): Promise<number> {
        const owned = await db.selectFrom('documentRequests').select('id').where('id', '=', requestId).where('workerId', '=', workerId).executeTakeFirst();
        if (!owned) return 0;
        const r = await db.updateTable('documentShares').set({ stoppedAt: at }).where('requestId', '=', requestId).where('stoppedAt', 'is', null).executeTakeFirst();
        return Number(r.numUpdatedRows);
      },
      /** What a company may look at now: shares of ITS requests that are not stopped and not over. */
      liveForCompany: (companyId: string, now: string) =>
        db
          .selectFrom('documentShares as s')
          .innerJoin('documentRequests as r', 'r.id', 's.requestId')
          .innerJoin('documents as d', 'd.id', 's.documentId')
          .innerJoin('users as u', 'u.id', 'r.workerId')
          .innerJoin('jobs as j', 'j.id', 'r.jobId')
          .select([
            's.id as shareId', 's.requestId', 's.showNumber', 's.expiresAt', 'r.workerId', 'r.createdAt as requestedAt', 'j.id as jobId', 'j.title as jobTitle',
            'u.name as workerName', 'u.avatarUrl as workerAvatarUrl', 'd.kind', 'd.status', 'd.last3', 'd.validUntil', 'd.checkedAt', 'd.fileId', 'd.numberSealed',
          ])
          .where('r.companyId', '=', companyId)
          .where('s.stoppedAt', 'is', null)
          .where('s.expiresAt', '>', now)
          .orderBy('r.createdAt', 'desc')
          .orderBy('s.id')
          .execute(),
      /** One share, but only when it is alive and belongs to this company. */
      async liveOfCompany(shareId: string, companyId: string, now: string) {
        return db
          .selectFrom('documentShares as s')
          .innerJoin('documentRequests as r', 'r.id', 's.requestId')
          .innerJoin('documents as d', 'd.id', 's.documentId')
          .select(['s.id as shareId', 's.showNumber', 's.requestId', 'r.companyId', 'r.workerId', 'd.id as documentId', 'd.kind', 'd.fileId', 'd.numberSealed', 'd.last3'])
          .where('s.id', '=', shareId)
          .where('r.companyId', '=', companyId)
          .where('s.stoppedAt', 'is', null)
          .where('s.expiresAt', '>', now)
          .executeTakeFirst();
      },
      /** A company lost its tick or was suspended: every paper it was allowed to see is closed at once. */
      async stopForCompany(companyId: string, at: string): Promise<number> {
        const ids = await db.selectFrom('documentRequests').select('id').where('companyId', '=', companyId).execute();
        if (ids.length === 0) return 0;
        const r = await db.updateTable('documentShares').set({ stoppedAt: at }).where('requestId', 'in', ids.map((i) => i.id)).where('stoppedAt', 'is', null).executeTakeFirst();
        return Number(r.numUpdatedRows);
      },
      /** The paper was replaced by a new photo: whoever could see the old one can no longer see it (they may ask again). */
      async stopForDocument(documentId: string, at: string): Promise<number> {
        const r = await db.updateTable('documentShares').set({ stoppedAt: at }).where('documentId', '=', documentId).where('stoppedAt', 'is', null).executeTakeFirst();
        return Number(r.numUpdatedRows);
      },
      /** The person was blocked: every paper they allowed anybody to see is closed at once. */
      async stopForWorker(workerId: string, at: string): Promise<number> {
        const ids = await db.selectFrom('documentRequests').select('id').where('workerId', '=', workerId).execute();
        if (ids.length === 0) return 0;
        const r = await db.updateTable('documentShares').set({ stoppedAt: at }).where('requestId', 'in', ids.map((i) => i.id)).where('stoppedAt', 'is', null).executeTakeFirst();
        return Number(r.numUpdatedRows);
      },
      /** True when this paper is shared right now with this worker's request (used to keep a paper from being swapped). */
      async liveCountForDocument(documentId: string, now: string): Promise<number> {
        return countOf(await db.selectFrom('documentShares').select((eb) => eb.fn.countAll().as('n')).where('documentId', '=', documentId).where('stoppedAt', 'is', null).where('expiresAt', '>', now).executeTakeFirst());
      },
    },

    views: {
      async insert(row: { id: string; shareId: string; viewerId: string; tokenHash: string; expiresAt: string; usedAt: string | null; createdAt: string }): Promise<void> {
        await db.insertInto('documentViews').values(row).execute();
      },
      byTokenHash: (tokenHash: string) => db.selectFrom('documentViews').selectAll().where('tokenHash', '=', tokenHash).executeTakeFirst(),
      /** Use the short link. Atomic: two phones with the same link cannot both open it. */
      async consume(id: string, viewerId: string, now: string): Promise<boolean> {
        const r = await db.updateTable('documentViews').set({ usedAt: now }).where('id', '=', id).where('viewerId', '=', viewerId).where('usedAt', 'is', null).where('expiresAt', '>', now).executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
      /** The looks that really happened (a link that was never opened is not a look). */
      usedOfShares: (shareIds: string[]) =>
        shareIds.length
          ? db.selectFrom('documentViews').select(['shareId', 'usedAt']).where('shareId', 'in', shareIds).where('usedAt', 'is not', null).orderBy('usedAt').execute()
          : Promise.resolve([]),
      async purgeOld(cutoff: string): Promise<number> {
        const r = await db.deleteFrom('documentViews').where('usedAt', 'is', null).where('expiresAt', '<', cutoff).executeTakeFirst();
        return Number(r.numDeletedRows);
      },
    },
  };
}
