import type { JobCategory, ServiceCategory } from '@banglarmokh/contracts';
import type { SolidIcon } from '@/components/ui/Fa';

/** A small icon for each group of jobs and services (filter chips, cards, empty states). Icons are only decoration, so screens hide them from screen readers. */
export const JOB_ICON: Record<JobCategory, SolidIcon> = {
  agriculture: 'wheat-awn',
  restaurant: 'utensils',
  construction: 'helmet-safety',
  delivery: 'motorcycle',
};

export const SERVICE_ICON: Record<ServiceCategory, SolidIcon> = {
  electrician: 'bolt',
  plumber: 'faucet-drip',
  laundry: 'shirt',
  legal: 'scale-balanced',
  shifting: 'truck',
};

/**
 * The prices shown on the "coming soon" payment sheet. They are only a preview of the design.
 * Nothing is charged anywhere in the app (see PaymentSheet), so changing them here changes no money.
 */
export const PRICE = { boost: '€14.99' } as const;

const DAY_MS = 86_400_000;

/**
 * A calendar day as "YYYY-MM-DD", counted in UTC, plus some days. The server decides which days can be booked
 * with the same UTC rule (today up to 180 days ahead), so the date picker and the server never disagree.
 */
export function bookableDay(plusDays = 0, now: Date = new Date()): string {
  return new Date(now.getTime() + plusDays * DAY_MS).toISOString().slice(0, 10);
}

export const MAX_BOOKING_DAYS_AHEAD = 180;

/** "2026-12-05" -> "Sat, 5 Dec" in the language of the screen. Always Latin digits, like every number in the app. */
export function dayText(day: string, lang: string): string {
  return new Intl.DateTimeFormat(`${lang}-u-nu-latn`, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00.000Z`));
}

/** True for a job posted in the last 3 days. The card shows a "New" badge for it. */
export function isFresh(iso: string, now: number = Date.now()): boolean {
  return now - new Date(iso).getTime() < 3 * DAY_MS;
}

/** "Transport, Meals , Contract" -> ["Transport", "Meals", "Contract"]. At most 5 perks, each at most 30 letters, no repeats. */
export function parsePerks(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n;]/)) {
    const perk = raw.trim().slice(0, 30);
    const key = perk.toLowerCase();
    if (perk.length === 0 || seen.has(key)) continue;
    seen.add(key);
    out.push(perk);
    if (out.length === 5) break;
  }
  return out;
}

/**
 * The text a person sends from a job or service chat with "Send my Portuguese CV".
 * The headings are always Portuguese, like the CV page (an employer in Portugal reads it).
 */
export function cvMessageText(cv: { fullName: string; phone: string; legalStatus: string; city: string; skills: string }): string {
  const lines = ['📄 Currículo Vitae', cv.fullName.trim()];
  // A CV made from the profile has no phone number: the employer answers in the chat, so no empty "Contacto:" line is sent.
  if (cv.phone.trim()) lines.push(`Contacto: ${cv.phone.trim()}`);
  lines.push(`Cidade: ${cv.city.trim()}`);
  if (cv.legalStatus.trim()) lines.push(`Situação legal: ${cv.legalStatus.trim()}`);
  lines.push(`Competências: ${cv.skills.trim()}`);
  return lines.join('\n');
}
