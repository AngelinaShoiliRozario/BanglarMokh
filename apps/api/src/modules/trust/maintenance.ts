import { trustLimits } from '@banglarmokh/contracts';
import type { Deps } from '../../types.js';
import { notify } from '../notifications/service.js';
import { DAY_SEC, dayOf, privateStoreOn } from './common.js';
import { RENEW_DAYS, refreshCompany } from './company-state.js';

export interface TrustMaintenanceResult {
  /** ID and Work-ready ticks whose end date has passed. */
  ticksExpired: number;
  papersExpired: number;
  companyChecksExpired: number;
  /** Companies whose "Verified" mark was looked at again because a check ran out. */
  companiesRechecked: number;
  referencesExpired: number;
  /** Photos of finished checks that were deleted for good (after 30 days). */
  filesDeleted: number;
  /** Photos that nobody attached to anything for a day. */
  unusedFilesDeleted: number;
  filesFailed: number;
  /** "Ends soon" messages sent. */
  reminders: number;
  sessionsRemoved: number;
  /** Names of the steps that stopped with an error (the other steps still ran). */
  failedSteps: string[];
}

export interface TrustMaintenanceOptions {
  /** For tests: the clock. */
  now?: Date;
  /** The most photos one run deletes of each kind. */
  maxFiles?: number;
  /** Called with the step name and the error. Never log a person's data here. */
  onError?: (step: string, err: unknown) => void;
}

/** A photo that nobody attached is deleted after one day. */
const UNUSED_PHOTO_HOURS = 24;

/**
 * The hourly housekeeping of Phases 6 and 7. The server runs it every hour (and `npm run staff:maintenance` runs it once):
 *  - ticks, papers, company checks and reference links whose end date has passed are closed, and the person is told,
 *  - a company that lost a good check loses its "Verified" mark in the same run (and every paper it may see is closed),
 *  - the "ends soon" reminder is sent once for each check (90 days for a permit, 14 days for a company check),
 *  - photos of finished checks are deleted for good after their 30 days, and photos that nobody used after one day,
 *  - old sessions of the team are removed.
 * Every step is independent: when one fails the others still run. Nothing here puts a name, a number or a text of a person in a log.
 */
export async function runTrustMaintenance(deps: Pick<Deps, 'db' | 'vault' | 'config'>, options: TrustMaintenanceOptions = {}): Promise<TrustMaintenanceResult> {
  const { db, vault, config } = deps;
  const f = config.features;
  const nowDate = options.now ?? new Date();
  const now = nowDate.toISOString();
  const maxFiles = options.maxFiles ?? 500;
  const result: TrustMaintenanceResult = {
    ticksExpired: 0, papersExpired: 0, companyChecksExpired: 0, companiesRechecked: 0, referencesExpired: 0,
    filesDeleted: 0, unusedFilesDeleted: 0, filesFailed: 0, reminders: 0, sessionsRemoved: 0, failedSteps: [],
  };
  const step = async (name: string, fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      result.failedSteps.push(name);
      options.onError?.(name, err);
    }
  };
  const privateOn = privateStoreOn({ config });

  if (f.verification) {
    await step('ticks', async () => {
      const gone = await db.verification.expireDue(now);
      result.ticksExpired = gone.length;
      for (const g of gone) {
        // Somebody who already sent the new permit is waiting for the checker: the answer will tell them.
        if ((await db.verification.pendingLevels(g.userId)).includes(g.level)) continue;
        await notify(db.notifications, { userId: g.userId, type: 'check_result', target: { type: 'verification', id: g.id }, data: { status: 'expired', kind: g.level } });
      }
    });
  }

  if (privateOn) {
    await step('papers', async () => {
      result.papersExpired = (await db.papers.documents.expireDue(dayOf(now), now)).length;
    });
  }

  if (f.companyChecks) {
    await step('company_checks', async () => {
      const gone = await db.checks.companyChecks.expireDue(now);
      result.companyChecksExpired = gone.length;
      const companies = [...new Set(gone.map((g) => g.companyId))];
      for (const companyId of companies) await db.transaction(async (tx) => void (await refreshCompany(tx, companyId, now)));
      result.companiesRechecked = companies.length;
      for (const g of gone) {
        const company = await db.companies.byId(g.companyId);
        if (!company) continue;
        if (await db.checks.companyChecks.pending(g.companyId, g.kind)) continue; // the newer one is already waiting
        await notify(db.notifications, { userId: company.ownerId, type: 'check_result', target: { type: 'company_check', id: g.id }, data: { status: 'expired', kind: g.kind } });
      }
    });
  }

  if (f.references) {
    await step('references', async () => {
      result.referencesExpired = await db.checks.references.expireDue(now);
    });
  }

  await step('reminders', async () => {
    if (f.verification) {
      const to = new Date(nowDate.getTime() + trustLimits.permitReminderDays * DAY_SEC * 1000).toISOString();
      for (const v of await db.verification.endingBetween(now, to)) {
        if (!(await db.verification.claimReminder(v.id, now))) continue; // another run took it
        if ((await db.verification.pendingLevels(v.userId)).includes('work_ready')) continue; // the new permit is already with a checker
        const days = Math.max(1, Math.ceil((Date.parse(v.expiresAt!) - nowDate.getTime()) / (DAY_SEC * 1000)));
        await notify(db.notifications, { userId: v.userId, type: 'permit_ending', target: { type: 'verification', id: v.id }, data: { count: days } });
        result.reminders += 1;
      }
    }
    if (f.companyChecks) {
      const to = new Date(nowDate.getTime() + RENEW_DAYS * DAY_SEC * 1000).toISOString();
      for (const c of await db.checks.companyChecks.endingBetween(now, to)) {
        if (!(await db.checks.companyChecks.claimReminder(c.id, now))) continue;
        const company = await db.companies.byId(c.companyId);
        if (!company || (await db.checks.companyChecks.pending(c.companyId, c.kind))) continue; // the newer one is already waiting
        await notify(db.notifications, { userId: company.ownerId, type: 'check_result', target: { type: 'company_check', id: c.id }, data: { status: 'ending', kind: c.kind } });
        result.reminders += 1;
      }
    }
  });

  if (privateOn) {
    await step('files', async () => {
      // Photos of finished checks: the file first, then the record. A file that cannot be deleted stays and is tried again next hour.
      for (const file of await db.privateFiles.dueForDeletion(now, maxFiles)) {
        try {
          await vault.remove(file.id);
          await db.privateFiles.remove(file.id);
          result.filesDeleted += 1;
        } catch (err) {
          result.filesFailed += 1;
          options.onError?.('file', err);
        }
      }
      // Photos nobody attached: the record first, and only if it is still unattached, so a photo attached a moment ago is never removed.
      const cutoff = new Date(nowDate.getTime() - UNUSED_PHOTO_HOURS * 3600_000).toISOString();
      for (const file of await db.privateFiles.unclaimedBefore(cutoff, maxFiles)) {
        try {
          if (!(await db.privateFiles.removeIfUnclaimed(file.id))) continue;
          await vault.remove(file.id);
          result.unusedFilesDeleted += 1;
        } catch (err) {
          result.filesFailed += 1;
          options.onError?.('file', err);
        }
      }
    });
  }

  await step('sessions', async () => {
    result.sessionsRemoved = await db.staff.sessions.purgeExpired(now);
  });

  return result;
}

/** What the log may say about a run: counts only. */
export const maintenanceSummary = (r: TrustMaintenanceResult): Record<string, number | string> => ({
  ticksExpired: r.ticksExpired, papersExpired: r.papersExpired, companyChecksExpired: r.companyChecksExpired, companiesRechecked: r.companiesRechecked,
  referencesExpired: r.referencesExpired, filesDeleted: r.filesDeleted, unusedFilesDeleted: r.unusedFilesDeleted, filesFailed: r.filesFailed,
  reminders: r.reminders, sessionsRemoved: r.sessionsRemoved, failedSteps: r.failedSteps.join(','),
});

