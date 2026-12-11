import { sql, type Insertable, type Kysely, type RawBuilder, type Selectable } from 'kysely';
import { lowerContains } from '../like.js';
import type { DB, JobApplicationsTable, JobQuestionsTable, JobsTable } from '../schema.js';

/** A job together with its company, the viewer's own application and two counters. */
export type JobRow = Selectable<JobsTable> & {
  companyName: string;
  companyVerifiedAt: string | null;
  ownerId: string;
  applicationStatus: string | null;
  questionCount: number;
  applicantCount: number;
};

export interface ApplicantRow {
  id: string;
  jobId: string;
  jobTitle: string;
  applicantId: string;
  applicantName: string;
  applicantAvatarUrl: string | null;
  applicantCity: string | null;
  cv: string;
  note: string;
  status: string;
  createdAt: string;
}

export interface ApplicationDetail extends Selectable<JobApplicationsTable> {
  jobTitle: string;
  companyId: string;
  ownerId: string;
}

export interface QuestionRow extends Selectable<JobQuestionsTable> {
  authorName: string;
  authorAvatarUrl: string | null;
  authorCity: string | null;
  /** Owner of the job's company: the only person who may answer. */
  ownerId: string;
}

/** Nobody sees the listing of someone who blocked them, or whom they blocked. `ownerColumn` is a fixed column name, never user input. */
const notBlocked = (viewerId: string, ownerColumn: 'c.owner_id') =>
  sql<boolean>`NOT EXISTS (
    SELECT 1 FROM blocks b
    WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = ${sql.raw(ownerColumn)})
       OR (b.blocker_id = ${sql.raw(ownerColumn)} AND b.blocked_id = ${viewerId})
  )`;

/** The filters of the Jobs list and of the Jobs search. */
export interface JobFilter {
  city?: string;
  category?: string;
  /** Lower-case words. Each word must be found in the title, the company name, the city or the place of the job. */
  words?: string[];
  /** Only jobs where the employer gives a place to live (provided or shared). */
  housing?: boolean;
  /** At least this many euros a month, read from the pay text. A job without a clear monthly pay is not found. */
  payMin?: number;
}

/**
 * The ONE rule of "which jobs may this person see in a list", plus the filters. The list and the count both use it,
 * so "Show 12 jobs" can never disagree with the jobs that are shown.
 * Open jobs of active employers only, and nobody sees the job of someone who blocked them (or whom they blocked).
 */
function jobConditions(viewerId: string, f: JobFilter): Array<RawBuilder<boolean>> {
  const parts: Array<RawBuilder<boolean>> = [sql<boolean>`j.status = 'active'`, sql<boolean>`u.status = 'active'`, notBlocked(viewerId, 'c.owner_id')];
  if (f.city) parts.push(sql<boolean>`j.city = ${f.city}`);
  if (f.category) parts.push(sql<boolean>`j.category = ${f.category}`);
  if (f.housing) parts.push(sql<boolean>`j.accommodation <> 'none'`);
  if (f.payMin !== undefined) parts.push(sql<boolean>`j.pay_month >= ${f.payMin}`);
  for (const w of f.words ?? []) {
    parts.push(sql<boolean>`(${lowerContains('j.title', w)} OR ${lowerContains('c.name', w)} OR ${lowerContains('j.city', w)} OR ${lowerContains('j.location', w)})`);
  }
  return parts;
}

export function createJobsRepo(db: Kysely<DB>) {
  const base = (viewerId: string) =>
    db
      .selectFrom('jobs as j')
      .innerJoin('companies as c', 'c.id', 'j.companyId')
      .innerJoin('users as u', 'u.id', 'c.ownerId')
      .leftJoin('jobApplications as ap', (join) => join.onRef('ap.jobId', '=', 'j.id').on('ap.applicantId', '=', viewerId))
      .selectAll('j')
      .select([
        'c.name as companyName',
        'c.verifiedAt as companyVerifiedAt',
        'c.ownerId as ownerId',
        'ap.status as applicationStatus',
        sql<number>`(SELECT CAST(COUNT(*) AS INTEGER) FROM job_questions q WHERE q.job_id = j.id AND q.status = 'visible')`.as('questionCount'),
        sql<number>`(SELECT CAST(COUNT(*) AS INTEGER) FROM job_applications a2 WHERE a2.job_id = j.id)`.as('applicantCount'),
      ]);

  return {
    insert: async (row: Insertable<JobsTable>) => {
      await db.insertInto('jobs').values(row).execute();
    },

    /** One job, whatever its state. The caller decides who may see it. */
    async byId(id: string, viewerId: string): Promise<JobRow | undefined> {
      return base(viewerId).where('j.id', '=', id).executeTakeFirst();
    },

    /** The public list: active jobs of active employers, minus people who blocked each other. One more than `limit` comes back, so the caller sees if there is a next page. */
    async list(viewerId: string, o: JobFilter & { cursor?: string; limit: number }): Promise<JobRow[]> {
      let q = base(viewerId);
      for (const part of jobConditions(viewerId, o)) q = q.where(part);
      if (o.cursor) q = q.where('j.id', '<', o.cursor);
      return q.orderBy('j.id', 'desc').limit(o.limit + 1).execute();
    },

    /** How many jobs match, counted up to `cap` (counting stops there). */
    async count(viewerId: string, f: JobFilter, cap: number): Promise<number> {
      let inner = db
        .selectFrom('jobs as j')
        .innerJoin('companies as c', 'c.id', 'j.companyId')
        .innerJoin('users as u', 'u.id', 'c.ownerId')
        .select(sql<number>`1`.as('one'));
      for (const part of jobConditions(viewerId, f)) inner = inner.where(part);
      const row = await db
        .selectFrom(inner.limit(cap).as('matches'))
        .select((eb) => eb.fn.countAll().as('n'))
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    /** The company's own jobs, open or closed (never the ones staff hid). */
    async listForCompany(companyId: string, viewerId: string, limit: number): Promise<JobRow[]> {
      return base(viewerId)
        .where('j.companyId', '=', companyId)
        .where('j.status', 'in', ['active', 'closed'])
        .orderBy('j.id', 'desc')
        .limit(limit)
        .execute();
    },

    async setStatus(id: string, status: 'active' | 'closed' | 'hidden', now: string): Promise<void> {
      await db.updateTable('jobs').set({ status, updatedAt: now }).where('id', '=', id).execute();
    },

    /** Deletes the job, its applications, questions and view marks. */
    async remove(id: string): Promise<void> {
      await db.deleteFrom('jobs').where('id', '=', id).execute();
    },

    async countActive(companyId: string): Promise<number> {
      const row = await db
        .selectFrom('jobs')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('companyId', '=', companyId)
        .where('status', '=', 'active')
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    async countApplicants(companyId: string): Promise<number> {
      const row = await db
        .selectFrom('jobApplications as a')
        .innerJoin('jobs as j', 'j.id', 'a.jobId')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('j.companyId', '=', companyId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    async countViews(companyId: string): Promise<number> {
      const row = await db
        .selectFrom('jobViews as v')
        .innerJoin('jobs as j', 'j.id', 'v.jobId')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('j.companyId', '=', companyId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    /** Remember that this person saw these jobs. A person counts once per job. */
    async recordViews(userId: string, jobIds: string[], now: string): Promise<void> {
      if (jobIds.length === 0) return;
      await db
        .insertInto('jobViews')
        .values(jobIds.map((jobId) => ({ jobId, userId, createdAt: now })))
        .onConflict((oc) => oc.doNothing())
        .execute();
    },

    /** The plain job row, with no viewer (used by the papers flow, which has its own checks). */
    basic: (id: string) => db.selectFrom('jobs').select(['id', 'companyId', 'title', 'status']).where('id', '=', id).executeTakeFirst(),

    /** Staff suspended the company: its open jobs are hidden. They are not opened again by themselves. */
    async hideActiveOfCompany(companyId: string, now: string): Promise<void> {
      await db.updateTable('jobs').set({ status: 'hidden', updatedAt: now }).where('companyId', '=', companyId).where('status', '=', 'active').execute();
    },

    /* ----- applications ----- */

    applications: {
      insert: async (row: Insertable<JobApplicationsTable>) => {
        await db.insertInto('jobApplications').values(row).execute();
      },

      /** Did this person apply for this job? */
      async exists(jobId: string, applicantId: string): Promise<boolean> {
        const r = await db.selectFrom('jobApplications').select('id').where('jobId', '=', jobId).where('applicantId', '=', applicantId).executeTakeFirst();
        return !!r;
      },

      /** "People placed": applications of this company that ended with "hired". Counted by the app, never typed by the company. */
      async hiredCount(companyId: string): Promise<number> {
        const r = await db
          .selectFrom('jobApplications as a')
          .innerJoin('jobs as j', 'j.id', 'a.jobId')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('j.companyId', '=', companyId)
          .where('a.status', '=', 'hired')
          .executeTakeFirst();
        return Number(r?.n ?? 0);
      },

      async byId(id: string): Promise<ApplicationDetail | undefined> {
        return db
          .selectFrom('jobApplications as a')
          .innerJoin('jobs as j', 'j.id', 'a.jobId')
          .innerJoin('companies as c', 'c.id', 'j.companyId')
          .selectAll('a')
          .select(['j.title as jobTitle', 'c.id as companyId', 'c.ownerId as ownerId'])
          .where('a.id', '=', id)
          .executeTakeFirst();
      },

      async setStatus(id: string, status: string, now: string): Promise<void> {
        await db.updateTable('jobApplications').set({ status, updatedAt: now }).where('id', '=', id).execute();
      },

      /** Newest first. */
      async listForCompany(companyId: string, o: { cursor?: string; limit: number }): Promise<ApplicantRow[]> {
        let q = db
          .selectFrom('jobApplications as a')
          .innerJoin('jobs as j', 'j.id', 'a.jobId')
          .innerJoin('users as u', 'u.id', 'a.applicantId')
          .select([
            'a.id as id',
            'a.jobId as jobId',
            'j.title as jobTitle',
            'a.applicantId as applicantId',
            'u.name as applicantName',
            'u.avatarUrl as applicantAvatarUrl',
            'u.city as applicantCity',
            'a.cv as cv',
            'a.note as note',
            'a.status as status',
            'a.createdAt as createdAt',
          ])
          .where('j.companyId', '=', companyId)
          .where('u.status', '=', 'active');
        if (o.cursor) q = q.where('a.id', '<', o.cursor);
        return q.orderBy('a.id', 'desc').limit(o.limit + 1).execute();
      },
    },

    /* ----- public questions ----- */

    questions: {
      insert: async (row: Insertable<JobQuestionsTable>) => {
        await db.insertInto('jobQuestions').values(row).execute();
      },

      async byId(id: string): Promise<QuestionRow | undefined> {
        return db
          .selectFrom('jobQuestions as q')
          .innerJoin('users as u', 'u.id', 'q.authorId')
          .innerJoin('jobs as j', 'j.id', 'q.jobId')
          .innerJoin('companies as c', 'c.id', 'j.companyId')
          .selectAll('q')
          .select(['u.name as authorName', 'u.avatarUrl as authorAvatarUrl', 'u.city as authorCity', 'c.ownerId as ownerId'])
          .where('q.id', '=', id)
          .executeTakeFirst();
      },

      /** Visible questions, oldest first, so a conversation reads top to bottom. */
      async listForJob(jobId: string, limit: number): Promise<QuestionRow[]> {
        return db
          .selectFrom('jobQuestions as q')
          .innerJoin('users as u', 'u.id', 'q.authorId')
          .innerJoin('jobs as j', 'j.id', 'q.jobId')
          .innerJoin('companies as c', 'c.id', 'j.companyId')
          .selectAll('q')
          .select(['u.name as authorName', 'u.avatarUrl as authorAvatarUrl', 'u.city as authorCity', 'c.ownerId as ownerId'])
          .where('q.jobId', '=', jobId)
          .where('q.status', '=', 'visible')
          .where('u.status', '=', 'active')
          .orderBy('q.id', 'asc')
          .limit(limit)
          .execute();
      },

      /** How many visible questions this person asked on this job (we allow only a few, so nobody can flood a job). */
      async countByAuthor(jobId: string, authorId: string): Promise<number> {
        const row = await db
          .selectFrom('jobQuestions')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('jobId', '=', jobId)
          .where('authorId', '=', authorId)
          .where('status', '=', 'visible')
          .executeTakeFirst();
        return Number(row?.n ?? 0);
      },

      /** true only if the question had no answer yet (an answer cannot be replaced by a second request). */
      async setAnswer(id: string, answer: string, now: string): Promise<boolean> {
        const res = await db
          .updateTable('jobQuestions')
          .set({ answer, answeredAt: now })
          .where('id', '=', id)
          .where('answer', 'is', null)
          .executeTakeFirst();
        return Number(res.numUpdatedRows) > 0;
      },

      async hide(id: string): Promise<void> {
        await db.updateTable('jobQuestions').set({ status: 'hidden' }).where('id', '=', id).execute();
      },
    },
  };
}
