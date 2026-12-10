import {
  companyCheckDays,
  requiredCompanyChecks,
  type CompanyCheckKind,
  type CompanyTrust,
  type MyCompanyChecks,
} from '@banglarmokh/contracts';
import type { CompanyCheckRow, CompanyRow, Repos } from '../../db/index.js';
import { nowIso } from '../../lib/time.js';
import { DAY_SEC } from './common.js';

/**
 * Phase 7: what a company or an agency must show before its page says "Verified".
 * Nobody pays for it and nobody types it in: a person of the team looks at each check and writes the date.
 */

export const requiredOf = (kind: string): readonly CompanyCheckKind[] => (kind === 'agency' ? requiredCompanyChecks.agency : requiredCompanyChecks.company);

/** How long before the end of a good check the company may send a newer one (so there is no gap). */
export const RENEW_DAYS = 14;

type Shown = { status: MyCompanyChecks['items'][number]['status']; checkedAt: string | null; expiresAt: string | null; note: string };

/** What one kind of check looks like right now: a good one counts even while a newer one waits. */
export function checkState(rows: CompanyCheckRow[], kind: string, now: string): Shown {
  const mine = rows.filter((r) => r.kind === kind); // newest first
  const good = mine.find((r) => r.status === 'ok' && (r.expiresAt === null || r.expiresAt > now));
  if (good) return { status: 'ok', checkedAt: good.checkedAt, expiresAt: good.expiresAt, note: '' };
  if (mine.some((r) => r.status === 'pending')) return { status: 'pending', checkedAt: null, expiresAt: null, note: '' };
  const last = mine[0];
  if (!last) return { status: 'missing', checkedAt: null, expiresAt: null, note: '' };
  if (last.status === 'ok') return { status: 'expired', checkedAt: last.checkedAt, expiresAt: last.expiresAt, note: '' };
  // Only the words of a checker who refused are shown. What the team writes when it takes a check back stays inside the team.
  return { status: last.status as Shown['status'], checkedAt: last.checkedAt, expiresAt: last.expiresAt, note: last.status === 'failed' ? last.note : '' };
}

/**
 * The one place that decides if a company wears the "Verified" mark: every check of its list is good, and nobody
 * suspended it. When it loses the mark, every paper it was allowed to see is closed at once.
 * Call it after every change (a decision, a check that ran out, a suspension, a new name). Returns the new state.
 */
export async function refreshCompany(db: Repos, companyId: string, now: string = nowIso()): Promise<boolean> {
  const c = await db.companies.byId(companyId);
  if (!c) return false;
  const rows = await db.checks.companyChecks.list(companyId);
  const complete = requiredOf(c.kind).every((k) => checkState(rows, k, now).status === 'ok');
  const verified = complete && c.suspendedAt === null;
  if (verified && !c.verifiedAt) await db.companies.setVerified(c.id, now);
  if (!verified) {
    if (c.verifiedAt) await db.companies.setVerified(c.id, null);
    await db.papers.shares.stopForCompany(c.id, now);
  }
  return verified;
}

export async function buildMyCompanyChecks(db: Repos, c: CompanyRow): Promise<MyCompanyChecks> {
  const now = nowIso();
  const rows = await db.checks.companyChecks.list(c.id);
  const items = requiredOf(c.kind).map((kind) => ({ kind, ...checkState(rows, kind, now) }));
  return {
    kind: c.kind as MyCompanyChecks['kind'],
    items,
    complete: items.every((i) => i.status === 'ok'),
    verified: c.verifiedAt !== null && c.suspendedAt === null,
    suspended: c.suspendedAt !== null,
    licenceNo: rows.find((r) => r.kind === 'licence' && r.licenceNo)?.licenceNo ?? null,
  };
}

/** What a worker sees on a company page. */
export async function buildCompanyTrust(db: Repos, c: CompanyRow): Promise<CompanyTrust> {
  const now = nowIso();
  const rows = await db.checks.companyChecks.list(c.id);
  const checks = requiredOf(c.kind).flatMap((kind) => {
    const s = checkState(rows, kind, now);
    return s.status === 'ok' && s.checkedAt ? [{ kind, at: s.checkedAt }] : [];
  });
  const agency =
    c.kind === 'agency'
      ? {
          // The licence number is public on purpose: a worker can look it up in the official list.
          licenceNo: checkState(rows, 'licence', now).status === 'ok' ? rows.find((r) => r.kind === 'licence' && r.status === 'ok')?.licenceNo ?? null : null,
          workersPay: 0 as const,
          placed: await db.jobs.applications.hiredCount(c.id),
          openComplaints: await db.reports.countOpen('company', c.id, 'fee'),
        }
      : null;
  return { name: c.name, city: c.city, kind: c.kind as CompanyTrust['kind'], verified: c.verifiedAt !== null && c.suspendedAt === null, suspended: c.suspendedAt !== null, checks, agency };
}


/** How long a passed check lasts when the paper has no end date of its own (null = no end). */
export function checkEnd(kind: CompanyCheckKind, now: string, paperEnd: string | null): string | null {
  if (kind === 'tax' || kind === 'social_security') return paperEnd ? `${paperEnd}T23:59:59.999Z` : null;
  if (kind === 'registry') return new Date(Date.parse(now) + companyCheckDays.registry * DAY_SEC * 1000).toISOString();
  if (kind === 'licence') return new Date(Date.parse(now) + companyCheckDays.licence * DAY_SEC * 1000).toISOString();
  return null;
}
