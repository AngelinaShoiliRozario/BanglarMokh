import type { DocumentKind } from '@banglarmokh/contracts';
import { todayDay } from './work';

/** The order of the papers in the box. */
export const PAPER_ORDER: readonly DocumentKind[] = ['passport', 'residence_permit', 'nif', 'niss', 'driving_licence', 'training'];

/** The three papers (besides the ID check) that "Work-ready" needs. */
export const WORK_PAPERS: readonly DocumentKind[] = ['residence_permit', 'nif', 'niss'];

/** Papers that have a photo and an end date, so they can be replaced by a new one. */
export const REPLACEABLE: readonly DocumentKind[] = ['passport', 'residence_permit', 'driving_licence'];

/** Papers that are only a number (the photo is not needed). */
export const NUMBER_ONLY: readonly DocumentKind[] = ['nif', 'niss'];

/** How many whole days are left until a day like "2026-12-31". Negative when the day has passed. */
export function daysUntil(day: string, today: string = todayDay()): number {
  const a = Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
  const b = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return Math.round((b - a) / 86_400_000);
}

/** The same limit as the server: the paper's end day is shown as a warning from this many days before. */
export const ENDS_SOON_DAYS = 90;

/** A good company check can be sent again this many days before it ends (the same as the server), so there is no gap. */
export const COMPANY_RENEW_DAYS = 14;

/** The last day the server accepts for a company paper ("good until"): two years from today, like the server counts. */
export function lastCompanyPaperDay(): string {
  return new Date(Date.now() + 2 * 365 * 86_400_000).toISOString().slice(0, 10);
}
