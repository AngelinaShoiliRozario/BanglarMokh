import type { Database, JobRow } from '../../db/index.js';
import { notFound, unprocessable } from '../../lib/errors.js';
import { containsSensitiveNumber } from '../../lib/sensitive.js';

/**
 * Texts in the Jobs and Services portals can be read by many people (or sent to an employer).
 * They must not carry bank, card, passport or residence-card numbers. Same rule as public posts.
 */
export function assertCleanText(...texts: Array<string | null | undefined>): void {
  if (texts.some((t) => !!t && containsSensitiveNumber(t))) {
    throw unprocessable('sensitive_data', 'Please remove bank, card or passport numbers. Never share them in public.');
  }
}

/**
 * Names and titles must not pretend to be the app or its staff, or claim a trust badge nobody gave.
 * (A scammer could write "Official BanglarMokh Jobs" or "Verified employer" to look safe.)
 */
const RESERVED_TITLE = /(banglarmokh|moderator|official|verified|staff)/i;
export function assertNotImpersonating(...texts: Array<string | null | undefined>): void {
  if (texts.some((t) => !!t && RESERVED_TITLE.test(t))) {
    throw unprocessable('reserved_name', 'Please choose another name');
  }
}

/** The company of this person, or a clear message that they must create one first. */
export async function requireCompany(db: Database, userId: string) {
  const company = await db.companies.byOwner(userId);
  if (!company) throw unprocessable('no_company', 'Create your company first');
  return company;
}

const DAY_MS = 86_400_000;
export const MAX_BOOKING_DAYS_AHEAD = 180;

/** A real calendar day (YYYY-MM-DD), from today up to 180 days ahead. "2026-02-31" is refused. */
export function isBookableDay(day: string, now: Date = new Date()): boolean {
  const d = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) return false;
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const ahead = Math.round((d.getTime() - today.getTime()) / DAY_MS);
  return ahead >= 0 && ahead <= MAX_BOOKING_DAYS_AHEAD;
}

/**
 * A job this person may see: open, from an active employer, and nobody blocked the other.
 * The employer also sees their own closed jobs. A job hidden by moderators is gone for everybody.
 */
export async function visibleJobFor(db: Database, viewerId: string, id: string): Promise<JobRow> {
  const job = await db.jobs.byId(id, viewerId);
  if (!job || job.status === 'hidden') throw notFound('Job not found');
  if (job.ownerId !== viewerId) {
    if (job.status !== 'active') throw notFound('Job not found');
    const owner = await db.users.byId(job.ownerId);
    if (!owner || owner.status !== 'active' || (await db.blocks.between(viewerId, job.ownerId))) throw notFound('Job not found');
  }
  return job;
}

/** My own job (open or closed). Everybody else gets "not found", so nobody can probe other companies' jobs. */
export async function ownedJobFor(db: Database, userId: string, id: string): Promise<JobRow> {
  const job = await db.jobs.byId(id, userId);
  if (!job || job.ownerId !== userId || job.status === 'hidden') throw notFound('Job not found');
  return job;
}
