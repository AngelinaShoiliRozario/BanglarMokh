import { describe, expect, it } from 'vitest';
import { MAX_BOOKING_DAYS_AHEAD, PRICE, bookableDay, cvMessageText, dayText, isFresh, parsePerks } from './marketplace';

describe('bookableDay', () => {
  it('counts calendar days in UTC, the same rule the server uses', () => {
    const now = new Date('2026-12-02T23:30:00.000Z');
    expect(bookableDay(0, now)).toBe('2026-12-02');
    expect(bookableDay(1, now)).toBe('2026-12-03');
    expect(bookableDay(30, now)).toBe('2027-01-01');
  });

  it('the last bookable day is 180 days ahead', () => {
    expect(MAX_BOOKING_DAYS_AHEAD).toBe(180);
    expect(bookableDay(MAX_BOOKING_DAYS_AHEAD, new Date('2026-12-02T00:00:00.000Z'))).toBe('2027-05-31');
  });
});

describe('dayText', () => {
  it('writes the weekday, the day and the month', () => {
    const text = dayText('2026-12-05', 'en');
    expect(text).toContain('Sat');
    expect(text).toContain('5');
    expect(text).toContain('Dec');
  });

  it('never uses Bangla digits, even when the screen is in Bangla', () => {
    const text = dayText('2026-12-05', 'bn');
    expect(text).toMatch(/5/);
    expect(text).not.toMatch(/[০-৯]/);
  });

  it('shows the same day in every time zone (the date is read as UTC)', () => {
    expect(dayText('2026-01-01', 'en')).toContain('1');
    expect(dayText('2026-01-01', 'en')).toContain('Jan');
  });
});

describe('isFresh', () => {
  const now = new Date('2026-12-10T12:00:00.000Z').getTime();
  it('is true for a job from the last 3 days', () => {
    expect(isFresh('2026-12-10T11:00:00.000Z', now)).toBe(true);
    expect(isFresh('2026-12-07T13:00:00.000Z', now)).toBe(true);
  });
  it('is false for an older job', () => {
    expect(isFresh('2026-12-07T11:00:00.000Z', now)).toBe(false);
    expect(isFresh('2026-11-01T00:00:00.000Z', now)).toBe(false);
  });
});

describe('parsePerks', () => {
  it('splits on commas, new lines and semicolons and trims every perk', () => {
    expect(parsePerks('Transport, Meals ;Contract\n  Staff meal ')).toEqual(['Transport', 'Meals', 'Contract', 'Staff meal']);
  });

  it('ignores empty pieces and repeats (the capital letters do not matter)', () => {
    expect(parsePerks(' , Meals,, meals , MEALS,')).toEqual(['Meals']);
    expect(parsePerks('')).toEqual([]);
  });

  it('keeps at most 5 perks and cuts each one to 30 letters, like the server rule', () => {
    expect(parsePerks('a,b,c,d,e,f,g')).toEqual(['a', 'b', 'c', 'd', 'e']);
    const long = 'x'.repeat(50);
    expect(parsePerks(long)[0]).toHaveLength(30);
  });
});

describe('cvMessageText', () => {
  const cv = { fullName: ' Rafi Ahmed ', phone: ' +351 912 345 678 ', legalStatus: ' NIF & NISS Ready ', city: ' Lisbon ', skills: ' Kitchen helper ' };

  it('uses Portuguese headings, because an employer in Portugal reads it', () => {
    const text = cvMessageText(cv);
    expect(text.split('\n')).toEqual([
      '📄 Currículo Vitae',
      'Rafi Ahmed',
      'Contacto: +351 912 345 678',
      'Cidade: Lisbon',
      'Situação legal: NIF & NISS Ready',
      'Competências: Kitchen helper',
    ]);
  });

  it('sends no empty phone line for a CV made from the profile (the employer answers in the chat)', () => {
    const text = cvMessageText({ ...cv, phone: '', legalStatus: '' });
    expect(text.split('\n')).toEqual(['📄 Currículo Vitae', 'Rafi Ahmed', 'Cidade: Lisbon', 'Competências: Kitchen helper']);
  });

  it('leaves out the legal status line when it is empty', () => {
    const text = cvMessageText({ ...cv, legalStatus: '   ' });
    expect(text).not.toContain('Situação legal');
    expect(text).toContain('Competências: Kitchen helper');
  });
});

describe('PRICE', () => {
  it('only holds the preview price of the "coming soon" job boost. There is no price for a green tick: trust is never sold', () => {
    expect(PRICE).toEqual({ boost: '€14.99' });
  });
});
