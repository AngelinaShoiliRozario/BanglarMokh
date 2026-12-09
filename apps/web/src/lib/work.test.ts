import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { cvLinkAddress, fullDate, isKnownLanguage, languageLine, languageName, monthText, openToWorkText, periodText, todayDay, trustAddress } from './work';

const en = i18n.getFixedT('en');
const bn = i18n.getFixedT('bn');
const pt = i18n.getFixedT('pt');

describe('dates on the profile and the CV', () => {
  it('writes a month and a full day with Latin digits, even for Bangla', () => {
    expect(monthText('2026-03', 'en')).toBe('Mar 2026');
    expect(fullDate('2027-01-10', 'en')).toBe('Jan 10, 2027');
    expect(fullDate('2027-01-10', 'bn')).toMatch(/10.*2027/);
    expect(fullDate('2026-12-05T10:30:00.000Z', 'pt')).toMatch(/5.*2026/);
  });

  it('writes a job period, with the word for "now" when the person still works there', () => {
    expect(periodText('2024-03', null, 'en', 'now')).toBe('Mar 2024 – now');
    expect(periodText('2024-03', '2025-08', 'en', 'now')).toBe('Mar 2024 – Aug 2025');
  });

  it('takes the day in UTC, like the server', () => {
    expect(todayDay(new Date('2026-12-09T23:59:59.000Z'))).toBe('2026-12-09');
  });
});

describe('language names and levels', () => {
  it('knows the one-tap languages and nothing else', () => {
    expect(isKnownLanguage('Bangla')).toBe(true);
    expect(isKnownLanguage('Klingon')).toBe(false);
  });

  it('shows a known language in the language of the screen or the CV and leaves a typed one alone', () => {
    expect(languageName(en, 'Bangla')).toBe('Bangla');
    expect(languageName(bn, 'Bangla')).toBe('বাংলা');
    expect(languageName(pt, 'Portuguese')).toBe('Português');
    expect(languageName(pt, 'Sylheti')).toBe('Sylheti');
  });

  it('puts the level behind the name', () => {
    expect(languageLine(en, { name: 'Portuguese', level: 'a2' })).toBe('Portuguese · A2');
    expect(languageLine(pt, { name: 'Bangla', level: 'native' }, 'paper')).toBe('Bengali · Nativo');
  });
});

describe('open to work', () => {
  const today = '2026-12-09';
  it('says nothing when the switch is off or missing', () => {
    expect(openToWorkText(en, null, 'en', today)).toBe('');
    expect(openToWorkText(en, { on: false, from: null, audience: 'employers' }, 'en', today)).toBe('');
  });
  it('says "open to work" now, or from a day that has not come yet', () => {
    expect(openToWorkText(en, { on: true, from: null, audience: 'everyone' }, 'en', today)).toBe('Open to work');
    expect(openToWorkText(en, { on: true, from: '2026-12-01', audience: 'everyone' }, 'en', today)).toBe('Open to work');
    expect(openToWorkText(en, { on: true, from: '2027-01-10', audience: 'everyone' }, 'en', today)).toBe('Open to work from Jan 10, 2027');
  });
});

describe('addresses', () => {
  it('builds the two public addresses from the origin', () => {
    expect(cvLinkAddress('https://app.example', 'abc')).toBe('https://app.example/c/abc');
    expect(trustAddress('https://app.example', 'xyz')).toBe('https://app.example/v/xyz');
  });
});
