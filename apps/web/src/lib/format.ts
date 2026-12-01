import { cities, districts } from '@banglarmokh/contracts/constants';
import type { TFunction } from 'i18next';

type City = (typeof cities)[number];
type District = (typeof districts)[number];

/** "Lisbon" in the language of the screen. A city we do not know is shown as it is. */
export function cityLabel(t: TFunction, city: string | null | undefined): string {
  if (!city) return '';
  return (cities as readonly string[]).includes(city) ? t(`common.cities.${city as City}`) : city;
}

/** "Sylhet" in the language of the screen. A district we do not know is shown as it is. */
export function districtLabel(t: TFunction, district: string | null | undefined): string {
  if (!district) return '';
  return (districts as readonly string[]).includes(district) ? t(`common.districts.${district as District}`) : district;
}

/** Always Latin digits (0-9), even in Bangla, so numbers look the same everywhere in the app. */
const locale = (lang: string) => `${lang}-u-nu-latn`;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "Now", "45 min", "2 h", "3 d", then a short date. Used on posts, answers, notifications. */
export function relativeTime(iso: string, t: TFunction, lang: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  if (diff < MIN) return t('common.time.now');
  if (diff < HOUR) return t('common.time.min', { count: Math.floor(diff / MIN) });
  if (diff < DAY) return t('common.time.hour', { count: Math.floor(diff / HOUR) });
  if (diff < 7 * DAY) return t('common.time.day', { count: Math.floor(diff / DAY) });
  return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short' }).format(new Date(iso));
}

/** "Active now", "Active 20 min ago", "Active yesterday". Empty when the person was last seen long ago. */
export function lastActiveText(t: TFunction, f: { online: boolean; lastActiveAt: string | null }, now: number = Date.now()): string {
  if (f.online) return t('friends.active.now');
  if (!f.lastActiveAt) return '';
  const diff = Math.max(0, now - new Date(f.lastActiveAt).getTime());
  if (diff < MIN) return t('friends.active.now');
  if (diff < HOUR) return t('friends.active.ago', { time: t('common.time.min', { count: Math.floor(diff / MIN) }) });
  if (diff < DAY) return t('friends.active.ago', { time: t('common.time.hour', { count: Math.floor(diff / HOUR) }) });
  if (diff < 2 * DAY) return t('friends.active.yesterday');
  return '';
}

/** Clock time inside a chat bubble, for example "20:41". */
export function clockTime(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(locale(lang), { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Time shown on the right of a chat list row: "2 min", "18:30", "Yesterday", "Mon", "3 Nov". */
export function chatListTime(iso: string, t: TFunction, lang: string, now: number = Date.now()): string {
  const at = new Date(iso).getTime();
  const diff = Math.max(0, now - at);
  if (diff < MIN) return t('common.time.now');
  if (diff < HOUR) return t('common.time.min', { count: Math.floor(diff / MIN) });
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return t('common.time.hour', { count: Math.floor(diff / HOUR) });
  if (days === 1) return t('common.time.yesterday');
  if (days < 7) return new Intl.DateTimeFormat(locale(lang), { weekday: 'short' }).format(new Date(iso));
  return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short' }).format(new Date(iso));
}

/** Day heading between chat messages: "Today", "Yesterday" or a date. */
export function dayLabel(iso: string, t: TFunction, lang: string, now: number = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso).getTime())) / DAY);
  if (days <= 0) return t('common.time.today');
  if (days === 1) return t('common.time.yesterday');
  return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'long' }).format(new Date(iso));
}

/** Same calendar day? Used to decide where a day heading goes. */
export function sameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a).getTime()) === startOfDay(new Date(b).getTime());
}

/** 2100 -> "2.1k". Plain and language neutral. */
export function compactNumber(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${trim(n / 1000)}k`;
  return `${trim(n / 1_000_000)}M`;
}
function trim(v: number): string {
  const s = v.toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}

/** 83 -> "1:23". Used for video length and voice messages. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
