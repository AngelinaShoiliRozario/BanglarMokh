import type { LanguageSkill, OpenToWork } from '@banglarmokh/contracts';
import type { TFunction } from 'i18next';

/** Always Latin digits (0-9), even in Bangla, so dates look the same everywhere in the app. */
const locale = (lang: string) => `${lang}-u-nu-latn`;

/**
 * The languages a person can pick with one tap. They are saved in English ("Bangla"), and every screen and every CV
 * shows them in the language of that screen or CV. A language the person typed himself is shown exactly as typed.
 */
export const knownLanguages = ['Bangla', 'English', 'Portuguese', 'Hindi', 'Urdu', 'Arabic', 'Spanish', 'French'] as const;
export type KnownLanguage = (typeof knownLanguages)[number];

export function isKnownLanguage(name: string): name is KnownLanguage {
  return (knownLanguages as readonly string[]).includes(name);
}

/** "Bangla" -> "বাংলা" on a Bangla CV. Unknown names stay as they are. */
export function languageName(t: TFunction, name: string): string {
  return isKnownLanguage(name) ? t(`work.langNames.${name}`) : name;
}

/** "Portuguese · A2" on a profile or a CV. `scope` picks the short level words of the screen or those of the paper. */
export function languageLine(t: TFunction, l: LanguageSkill, scope: 'screen' | 'paper' = 'screen'): string {
  const level = scope === 'paper' ? t(`work.paper.level.${l.level}`) : t(`work.levelShort.${l.level}`);
  return `${languageName(t, l.name)} · ${level}`;
}

/** "2026-03" -> "Mar 2026". */
export function monthText(month: string, lang: string): string {
  return new Intl.DateTimeFormat(locale(lang), { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00.000Z`));
}

/** "2026-03-15" (or a full time) -> "15 Mar 2026". */
export function fullDate(day: string, lang: string): string {
  return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(day.length === 10 ? `${day}T00:00:00.000Z` : day));
}

/** "Mar 2024 – now" or "Mar 2024 – Aug 2025". `now` is the word for "still working there" in the language of the screen or the CV. */
export function periodText(startMonth: string, endMonth: string | null, lang: string, now: string): string {
  return `${monthText(startMonth, lang)} – ${endMonth ? monthText(endMonth, lang) : now}`;
}

/** Today as "YYYY-MM-DD" in UTC, the same day rule the server uses for dates. */
export function todayDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** "Open to work" or "Open to work from 12 Jan 2027". Empty when the switch is off. */
export function openToWorkText(t: TFunction, open: OpenToWork | null, lang: string, today: string = todayDay()): string {
  if (!open || !open.on) return '';
  if (open.from && open.from > today) return t('work.open.from', { date: fullDate(open.from, lang) });
  return t('work.open.now');
}

/** The address a private CV link opens. The secret part never goes anywhere except into this one address. */
export function cvLinkAddress(origin: string, token: string): string {
  return `${origin}/c/${token}`;
}

/** The address the QR code on a CV opens. */
export function trustAddress(origin: string, code: string): string {
  return `${origin}/v/${code}`;
}
