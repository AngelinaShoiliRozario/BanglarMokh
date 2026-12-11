import { describe, expect, it } from 'vitest';
import { parseMonthlyPay } from '../src/lib/pay.js';
import { foldForSearch, listWords, searchWords } from '../src/lib/text.js';

describe('the monthly pay of a job (for the "Pay per month" filter)', () => {
  it.each([
    ['€1,150 / month', 1150],
    ['1.150€ por mês', 1150],
    ['€1,150.50 / month', 1150],
    ['900 euros', 900],
    ['€900-€1000', 900],
    ['€ 1 150 / mês', 1150],
    ['1 150 €', 1150],
    ['Salário: 1200', 1200],
  ])('%s -> %s', (text, pay) => {
    expect(parseMonthlyPay(text)).toBe(pay);
  });

  it.each([
    ['€7.50/hour'],
    ['€7,50 por hora'],
    ['€50 per day'],
    ['€50 por dia'],
    ['€300 per week'],
    ['6.50'],
    ['To be agreed'],
    [''],
    ['€25000 / month'], // more than any real monthly pay: probably a typing mistake
    ['€80 / month'], // less than any real monthly pay: probably an hour rate without the word
  ])('%s -> null (a rate for another period is never guessed into a month)', (text) => {
    expect(parseMonthlyPay(text)).toBeNull();
  });
});

describe('searchWords', () => {
  it('splits, drops "#", one-letter words and repeats, and keeps at most 5 words', () => {
    expect(searchWords('  Cook   LISBON #room a ')).toEqual(['Cook', 'LISBON', 'room']);
    expect(searchWords('cook Cook COOK')).toEqual(['cook']);
    expect(searchWords('one two three four five six seven')).toEqual(['one', 'two', 'three', 'four', 'five']);
  });

  it('cuts a very long word at 30 characters', () => {
    expect(searchWords('x'.repeat(100))[0]).toHaveLength(30);
  });

  it('keeps "%" and "_" as letters (the database layer escapes them), but a lone one is too short', () => {
    expect(searchWords('100% sure')).toEqual(['100%', 'sure']);
    expect(searchWords('% _')).toEqual([]);
  });

  it('works with Bangla words', () => {
    const word = String.fromCodePoint(0x09ac, 0x09be, 0x0982, 0x09b2, 0x09be);
    expect(searchWords(`${word} job`)).toEqual([word, 'job']);
  });
});

describe('listWords (the small search boxes of Jobs, Services and Groups)', () => {
  it('no text means no filter', () => {
    expect(listWords(undefined)).toEqual([]);
    expect(listWords('')).toEqual([]);
    expect(listWords('   ')).toEqual([]);
  });
  it('lower-cases the words', () => {
    expect(listWords('Cook LISBON')).toEqual(['cook', 'lisbon']);
  });
  it('text without any usable word means "nothing can match", never "everything"', () => {
    expect(listWords('%')).toBeNull();
    expect(listWords('a')).toBeNull();
    expect(listWords('# _')).toBeNull();
  });
});

describe('foldForSearch', () => {
  it('removes accents from Latin letters and lower-cases', () => {
    expect(foldForSearch('Ação  de  Graças')).toBe('acao de gracas');
    expect(foldForSearch('ÉCOLE')).toBe('ecole');
  });
  it('leaves Bangla words whole (vowel signs are marks, but they come after Bangla letters, not Latin ones)', () => {
    const word = String.fromCodePoint(0x09ac, 0x09be, 0x0982, 0x09b2, 0x09be);
    expect(foldForSearch(`  ${word}  `)).toBe(word);
    expect(foldForSearch(`${word} Café`)).toBe(`${word} cafe`);
  });
});
