import type { Kysely, Selectable } from 'kysely';
import type { CompanyChecksTable, DB, JobRequirementsTable, WorkReferencesTable } from '../schema.js';

export type CompanyCheckRow = Selectable<CompanyChecksTable>;
export type JobRequirementsRow = Selectable<JobRequirementsTable>;
export type ReferenceRow = Selectable<WorkReferencesTable>;

const countOf = (r: { n: unknown } | undefined): number => Number(r?.n ?? 0);

/** The checklist of a company or an agency, the papers a job needs, and the references of a person. */
export function createChecksRepo(db: Kysely<DB>) {
  return {
    companyChecks: {
      /** Every check of a company, newest first. Older good ones stay until a newer good one takes their place. */
      list: (companyId: string): Promise<CompanyCheckRow[]> => db.selectFrom('companyChecks').selectAll().where('companyId', '=', companyId).orderBy('submittedAt', 'desc').orderBy('id', 'desc').execute(),
      pending: (companyId: string, kind: string) => db.selectFrom('companyChecks').selectAll().where('companyId', '=', companyId).where('kind', '=', kind).where('status', '=', 'pending').executeTakeFirst(),
      byId: (id: string) => db.selectFrom('companyChecks').selectAll().where('id', '=', id).executeTakeFirst(),
      /** A new submission. Old refused or run-out rows of the same kind are cleaned away. Call it inside a transaction. */
      async submit(row: CompanyCheckRow): Promise<void> {
        await db.deleteFrom('companyChecks').where('companyId', '=', row.companyId).where('kind', '=', row.kind).where('status', 'in', ['failed', 'expired']).execute();
        await db.insertInto('companyChecks').values(row).execute();
      },
      queue: (max: number) =>
        db
          .selectFrom('companyChecks as k')
          .innerJoin('companies as c', 'c.id', 'k.companyId')
          .select(['k.id', 'k.kind', 'k.submittedAt', 'k.companyId', 'c.name as companyName'])
          .where('k.status', '=', 'pending')
          .orderBy('k.submittedAt')
          .orderBy('k.id')
          .limit(max)
          .execute(),
      /** Accept or refuse. It works only on a check that is still waiting. A newer good check replaces the older good ones of its kind. */
      async decide(row: CompanyCheckRow, patch: { status: 'ok' | 'failed'; checkedAt: string; checkedBy: string; expiresAt: string | null; validUntil?: string | null; note: string }): Promise<boolean> {
        const { validUntil, ...rest } = patch;
        const r = await db
          .updateTable('companyChecks')
          // The registry access code is only needed while a person looks at it, so it is wiped as soon as the check is decided.
          .set({ ...rest, ...(validUntil !== undefined ? { validUntil } : {}), codeSealed: null, updatedAt: patch.checkedAt })
          .where('id', '=', row.id)
          .where('status', '=', 'pending')
          .executeTakeFirst();
        const changed = Number(r.numUpdatedRows) > 0;
        if (changed && patch.status === 'ok') {
          await db.deleteFrom('companyChecks').where('companyId', '=', row.companyId).where('kind', '=', row.kind).where('status', '=', 'ok').where('id', '!=', row.id).execute();
        }
        return changed;
      },
      /** Take a check back (proof of abuse) or mark it as run out. Every good row of that kind is closed. */
      async close(companyId: string, kind: string, status: 'failed' | 'expired' | 'revoked', note: string, at: string): Promise<number> {
        const r = await db.updateTable('companyChecks').set({ status, note, updatedAt: at }).where('companyId', '=', companyId).where('kind', '=', kind).where('status', '=', 'ok').executeTakeFirst();
        return Number(r.numUpdatedRows);
      },
      /** The name or the tax number changed: what was checked for the old one is no longer true. Waiting checks of those kinds end too. */
      async invalidate(companyId: string, kinds: string[], note: string, at: string): Promise<void> {
        if (kinds.length === 0) return;
        await db.updateTable('companyChecks').set({ status: 'expired', note, codeSealed: null, updatedAt: at }).where('companyId', '=', companyId).where('kind', 'in', kinds).where('status', 'in', ['ok', 'pending']).execute();
      },
      /** Checks whose end date has passed. Returns what ran out (the companies to look at again, and who to tell). Each row is taken one by one, so two servers never both report the same one. */
      async expireDue(now: string): Promise<Array<{ id: string; companyId: string; kind: string }>> {
        const due = await db.selectFrom('companyChecks').select(['id', 'companyId', 'kind']).where('status', '=', 'ok').where('expiresAt', 'is not', null).where('expiresAt', '<=', now).execute();
        const taken: typeof due = [];
        for (const d of due) {
          const r = await db.updateTable('companyChecks').set({ status: 'expired', updatedAt: now }).where('id', '=', d.id).where('status', '=', 'ok').executeTakeFirst();
          if (Number(r.numUpdatedRows) > 0) taken.push(d);
        }
        return taken;
      },
      /** Good checks that end within the window and were not reminded yet (the reminder is sent once). */
      endingBetween: (from: string, to: string) =>
        db
          .selectFrom('companyChecks')
          .select(['id', 'companyId', 'kind', 'expiresAt'])
          .where('status', '=', 'ok')
          .where('remindedAt', 'is', null)
          .where('expiresAt', '>', from)
          .where('expiresAt', '<=', to)
          .execute(),
      /** Take the reminder for this check. Only one caller gets "true", so the message is sent once. */
      async claimReminder(id: string, at: string): Promise<boolean> {
        const r = await db.updateTable('companyChecks').set({ remindedAt: at }).where('id', '=', id).where('remindedAt', 'is', null).executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
    },

    jobRequirements: {
      get: (jobId: string) => db.selectFrom('jobRequirements').selectAll().where('jobId', '=', jobId).executeTakeFirst(),
      many: (jobIds: string[]): Promise<JobRequirementsRow[]> => (jobIds.length ? db.selectFrom('jobRequirements').selectAll().where('jobId', 'in', jobIds).execute() : Promise.resolve([])),
      async put(row: JobRequirementsRow): Promise<void> {
        await db.deleteFrom('jobRequirements').where('jobId', '=', row.jobId).execute();
        await db.insertInto('jobRequirements').values(row).execute();
      },
    },

    references: {
      async insert(row: ReferenceRow): Promise<void> {
        await db.insertInto('workReferences').values(row).execute();
      },
      byTokenHash: (tokenHash: string) => db.selectFrom('workReferences').selectAll().where('tokenHash', '=', tokenHash).executeTakeFirst(),
      /** My references with the job they are about. */
      listOf: (userId: string) =>
        db
          .selectFrom('workReferences as r')
          .innerJoin('workHistory as w', 'w.id', 'r.workId')
          .select(['r.id', 'r.workId', 'r.refereeName', 'r.status', 'r.relation', 'r.createdAt', 'r.expiresAt', 'r.answeredAt', 'w.employer', 'w.title as jobTitle', 'w.startMonth', 'w.endMonth'])
          .where('r.userId', '=', userId)
          .orderBy('r.createdAt', 'desc')
          .orderBy('r.id', 'desc')
          .execute(),
      async countOf(userId: string): Promise<number> {
        return countOf(await db.selectFrom('workReferences').select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).executeTakeFirst());
      },
      async confirmedCount(userId: string): Promise<number> {
        return countOf(await db.selectFrom('workReferences').select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).where('status', '=', 'confirmed').executeTakeFirst());
      },
      /** The day the person got their Nth confirmed reference (null while they have fewer). It is the date of the "References" tick. */
      async trustedSince(userId: string, needed: number): Promise<string | null> {
        const rows = await db.selectFrom('workReferences').select('answeredAt').where('userId', '=', userId).where('status', '=', 'confirmed').orderBy('answeredAt').orderBy('id').limit(needed).execute();
        return rows.length >= needed ? rows[needed - 1]!.answeredAt : null;
      },
      /** The employers (lower case) that already have a live reference, so a second one for the same company is refused. */
      liveEmployers: (userId: string) =>
        db
          .selectFrom('workReferences as r')
          .innerJoin('workHistory as w', 'w.id', 'r.workId')
          .select(['w.employer', 'r.workId'])
          .where('r.userId', '=', userId)
          .where('r.status', 'in', ['sent', 'confirmed'])
          .execute(),
      /** Another person gave this phone as a referee for this person (the same phone cannot confirm two jobs of one person). */
      async phoneUsedFor(userId: string, refereeHash: string): Promise<number> {
        return countOf(
          await db.selectFrom('workReferences').select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).where('refereeHash', '=', refereeHash).where('status', 'in', ['sent', 'confirmed']).executeTakeFirst(),
        );
      },
      /** The request behind a link, with the job it is about and the name of the person. Used by the page that needs no login. */
      inviteByTokenHash: (tokenHash: string) =>
        db
          .selectFrom('workReferences as r')
          .innerJoin('workHistory as w', 'w.id', 'r.workId')
          .innerJoin('users as u', 'u.id', 'r.userId')
          .select(['r.id', 'r.userId', 'r.workId', 'r.refereeName', 'r.status', 'r.expiresAt', 'w.title', 'w.employer', 'w.startMonth', 'w.endMonth', 'u.name as personName', 'u.status as personStatus'])
          .where('r.tokenHash', '=', tokenHash)
          .executeTakeFirst(),
      /** How many times this phone was asked (by anybody) since the time. */
      async countForReferee(refereeHash: string, since: string): Promise<number> {
        return countOf(await db.selectFrom('workReferences').select((eb) => eb.fn.countAll().as('n')).where('refereeHash', '=', refereeHash).where('createdAt', '>=', since).executeTakeFirst());
      },
      async confirmedForWork(workId: string): Promise<number> {
        return countOf(await db.selectFrom('workReferences').select((eb) => eb.fn.countAll().as('n')).where('workId', '=', workId).where('status', '=', 'confirmed').executeTakeFirst());
      },
      /** The job text changed: what was asked and confirmed was about the old text, so it no longer counts and old links stop. */
      async voidForWork(workId: string): Promise<void> {
        await db.updateTable('workReferences').set({ status: 'expired' }).where('workId', '=', workId).where('status', 'in', ['sent', 'confirmed']).execute();
      },
      /** Answer. It works once, only while the request is still open. */
      async answer(id: string, patch: { status: 'confirmed' | 'declined'; relation: string | null; answeredAt: string }, now: string): Promise<boolean> {
        const r = await db.updateTable('workReferences').set(patch).where('id', '=', id).where('status', '=', 'sent').where('expiresAt', '>', now).executeTakeFirst();
        return Number(r.numUpdatedRows) > 0;
      },
      async expireDue(now: string): Promise<number> {
        const r = await db.updateTable('workReferences').set({ status: 'expired' }).where('status', '=', 'sent').where('expiresAt', '<=', now).executeTakeFirst();
        return Number(r.numUpdatedRows);
      },
      /** SMS to referees sent since the time (they share the daily budget of the login codes). */
      async countSince(since: string): Promise<number> {
        return countOf(await db.selectFrom('workReferences').select((eb) => eb.fn.countAll().as('n')).where('createdAt', '>=', since).executeTakeFirst());
      },
      async remove(id: string, userId: string): Promise<boolean> {
        const r = await db.deleteFrom('workReferences').where('id', '=', id).where('userId', '=', userId).executeTakeFirst();
        return Number(r.numDeletedRows) > 0;
      },
      /** GDPR erasure: the reference requests of this person (the names and the keyed phone hashes of the referees go with them). */
      async eraseUser(userId: string): Promise<void> {
        await db.deleteFrom('workReferences').where('userId', '=', userId).execute();
      },
    },
  };
}
