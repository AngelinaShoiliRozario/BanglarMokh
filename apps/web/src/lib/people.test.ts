import { describe, expect, it } from 'vitest';
import { firstName, initials, toneClass, toneClassByNumber, TONES, toneIndex } from './people';

describe('people helpers', () => {
  it('makes initials from the first and the last name', () => {
    expect(initials('Rafi Ahmed')).toBe('RA');
    expect(initials('  rafi   ahmed  khan ')).toBe('RK');
  });

  it('uses two letters of a single name and a question mark for nothing', () => {
    expect(initials('Rafi')).toBe('RA');
    expect(initials('   ')).toBe('?');
  });

  it('works with Bangla letters without cutting a letter in half', () => {
    const result = initials('রাফি আহমেদ');
    expect(result.length).toBeGreaterThan(0);
    expect(result.normalize('NFC')).toBe(result);
    expect(result).not.toMatch(/[া-ৌ্]$/u); // never ends with a bare vowel sign or virama
  });

  it('gives the same colour to the same person every time, and always a real colour', () => {
    const id = '01a22c46-2b11-7422-a280-d6297902c0dc';
    expect(toneClass(id)).toBe(toneClass(id));
    expect(TONES).toContain(toneClass(id) as (typeof TONES)[number]);
    const seen = new Set(Array.from({ length: 200 }, (_, i) => toneIndex(`user-${i}`)));
    expect(seen.size).toBe(TONES.length); // all colours get used
  });

  it('accepts any whole number for a group colour', () => {
    expect(toneClassByNumber(-1)).toBe(TONES[TONES.length - 1]);
    expect(toneClassByNumber(TONES.length)).toBe(TONES[0]);
  });

  it('takes the first name', () => {
    expect(firstName('Rafi Ahmed')).toBe('Rafi');
    expect(firstName('Rafi')).toBe('Rafi');
  });
});
