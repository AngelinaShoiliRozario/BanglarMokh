import { describe, expect, it } from 'vitest';
import { digitsOnly, displayNumber, groupNumber, looksLikeNumber } from './phone';

describe('phone helpers', () => {
  it('keeps only digits', () => {
    expect(digitsOnly('+351 912-345-678')).toBe('351912345678');
    expect(digitsOnly('abc')).toBe('');
  });

  it('groups a Portuguese number in threes', () => {
    expect(groupNumber('PT', '912345678')).toBe('912 345 678');
    expect(groupNumber('PT', '91234')).toBe('912 34');
  });

  it('drops the leading zero of a Bangladeshi number and groups it 4-3-3', () => {
    expect(groupNumber('BD', '01712345678')).toBe('1712 345 678');
    expect(groupNumber('BD', '1712345678')).toBe('1712 345 678');
  });

  it('shows the country code in front', () => {
    expect(displayNumber('PT', '912345678')).toBe('+351 912 345 678');
    expect(displayNumber('BD', '01712345678')).toBe('+880 1712 345 678');
  });

  it('rejects numbers that are clearly too short or too long before asking the server', () => {
    expect(looksLikeNumber('12345')).toBe(false);
    expect(looksLikeNumber('912 345 678')).toBe(true);
    expect(looksLikeNumber('1'.repeat(16))).toBe(false);
  });
});
