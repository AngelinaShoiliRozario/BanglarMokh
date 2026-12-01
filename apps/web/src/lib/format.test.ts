import type { TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { chatListTime, clock, compactNumber, dayLabel, lastActiveText, relativeTime, sameDay } from './format';

const NOW = new Date('2026-12-01T12:00:00.000Z').getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

let t: TFunction;
beforeAll(async () => {
  await i18n.changeLanguage('en');
  t = i18n.getFixedT('en') as unknown as TFunction;
});

describe('clock and numbers', () => {
  it('writes seconds as m:ss', () => {
    expect(clock(83)).toBe('1:23');
    expect(clock(0)).toBe('0:00');
    expect(clock(-5)).toBe('0:00');
    expect(clock(59.6)).toBe('1:00');
  });

  it('makes big numbers short', () => {
    expect(compactNumber(999)).toBe('999');
    expect(compactNumber(2100)).toBe('2.1k');
    expect(compactNumber(2000)).toBe('2k');
    expect(compactNumber(1_500_000)).toBe('1.5M');
  });
});

describe('relativeTime', () => {
  it('goes from now to minutes, hours and days', () => {
    expect(relativeTime(ago(10_000), t, 'en', NOW)).toBe(t('common.time.now'));
    expect(relativeTime(ago(5 * MIN), t, 'en', NOW)).toBe(t('common.time.min', { count: 5 }));
    expect(relativeTime(ago(3 * HOUR), t, 'en', NOW)).toBe(t('common.time.hour', { count: 3 }));
    expect(relativeTime(ago(2 * DAY), t, 'en', NOW)).toBe(t('common.time.day', { count: 2 }));
  });

  it('shows a date after a week, with Latin digits', () => {
    const text = relativeTime(ago(20 * DAY), t, 'bn', NOW);
    expect(text).toMatch(/[0-9]/);
    expect(text).not.toMatch(/[০-৯]/); // no Bangla digits
  });

  it('never goes into the future', () => {
    expect(relativeTime(new Date(NOW + HOUR).toISOString(), t, 'en', NOW)).toBe(t('common.time.now'));
  });
});

describe('chat times', () => {
  it('labels days', () => {
    expect(dayLabel(ago(1000), t, 'en', NOW)).toBe(t('common.time.today'));
    expect(dayLabel(new Date(NOW - DAY).toISOString(), t, 'en', NOW)).toBe(t('common.time.yesterday'));
  });

  it('knows whether two times are on the same day', () => {
    expect(sameDay('2026-12-01T01:00:00.000Z', '2026-12-01T01:30:00.000Z')).toBe(true);
    expect(sameDay('2026-12-01T12:00:00.000Z', '2026-11-28T12:00:00.000Z')).toBe(false);
  });

  it('shows minutes for a fresh chat row', () => {
    expect(chatListTime(ago(4 * MIN), t, 'en', NOW)).toBe(t('common.time.min', { count: 4 }));
  });
});

describe('lastActiveText', () => {
  it('says active now for online friends and nothing for people who were seen long ago', () => {
    expect(lastActiveText(t, { online: true, lastActiveAt: null }, NOW)).toBe(t('friends.active.now'));
    expect(lastActiveText(t, { online: false, lastActiveAt: ago(10 * DAY) }, NOW)).toBe('');
    expect(lastActiveText(t, { online: false, lastActiveAt: null }, NOW)).toBe('');
  });
});
