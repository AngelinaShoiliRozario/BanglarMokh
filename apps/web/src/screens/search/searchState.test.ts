import { describe, expect, it } from 'vitest';
import {
  NO_FILTERS,
  activeFilters,
  cleanQuery,
  clearOne,
  filterPatch,
  isSearchable,
  isTagQuery,
  patchParams,
  readSearch,
  relevantFilters,
  shownCount,
  toJobFilters,
  toPostFilters,
  toServiceFilters,
} from './searchState';

const read = (qs: string) => readSearch(new URLSearchParams(qs));

describe('search address: reading', () => {
  it('an empty address is the Top tab, no text, every filter off', () => {
    expect(read('')).toEqual({ q: '', tab: 'top', filters: NO_FILTERS });
  });

  it('reads the text, the tab and every filter', () => {
    const state = read('q=room&tab=jobs&city=Lisbon&type=photos&when=week&sort=helpful&category=agriculture&housing=1&pay=1000');
    expect(state.q).toBe('room');
    expect(state.tab).toBe('jobs');
    expect(state.filters).toEqual({ city: 'Lisbon', type: 'photos', when: 'week', sort: 'helpful', category: 'agriculture', housing: true, payMin: 1000 });
  });

  it('ignores every value that is not on the fixed lists (nothing from the address is trusted)', () => {
    const state = read('tab=admin&city=Paris&type=exe&when=never&sort=random&category=hacker&housing=yes&pay=999999');
    expect(state.tab).toBe('top');
    expect(state.filters).toEqual(NO_FILTERS);
  });

  it('cleans the text: one line, no control characters, at most 60 letters', () => {
    expect(cleanQuery('  two   words \n\t here ')).toBe('two words here');
    expect(cleanQuery('a\u0000b\u0007c')).toBe('a b c');
    expect(cleanQuery('x'.repeat(100))).toHaveLength(60);
    // Bangla letters count by letter, not by byte, and a letter is never cut in half.
    const bangla = String.fromCodePoint(0x9ac, 0x9be, 0x982, 0x9b2, 0x9be);
    expect([...cleanQuery(bangla.repeat(30))].length).toBeLessThanOrEqual(60);
    expect(cleanQuery(bangla)).toBe(bangla);
  });
});

describe('search text rules', () => {
  it('needs 2 letters, not counting the # of a tag', () => {
    expect(isSearchable('')).toBe(false);
    expect(isSearchable('a')).toBe(false);
    expect(isSearchable('#')).toBe(false);
    expect(isSearchable('#a')).toBe(false);
    expect(isSearchable('ab')).toBe(true);
    expect(isSearchable('#ab')).toBe(true);
    expect(isSearchable(String.fromCodePoint(0x998, 0x9b0))).toBe(true); // ঘর is two letters
  });

  it('a text that starts with # is a tag search', () => {
    expect(isTagQuery('#room')).toBe(true);
    expect(isTagQuery('room')).toBe(false);
    expect(isTagQuery('a #room')).toBe(false);
  });

  it('a count over the cap is shown as 1000+', () => {
    expect(shownCount(0)).toBe('0');
    expect(shownCount(42)).toBe('42');
    expect(shownCount(999)).toBe('999');
    expect(shownCount(1000)).toBe('1000+');
    expect(shownCount(5000)).toBe('1000+');
  });
});

describe('search address: writing', () => {
  it('sets values, removes the ones given as undefined, and keeps the rest', () => {
    const next = patchParams(new URLSearchParams('q=room&tab=posts&city=Lisbon'), { tab: 'jobs', city: undefined, pay: '1000' });
    expect(Object.fromEntries(next)).toEqual({ q: 'room', tab: 'jobs', pay: '1000' });
  });

  it('does not change the address it was given', () => {
    const current = new URLSearchParams('q=room');
    patchParams(current, { q: undefined });
    expect(current.get('q')).toBe('room');
  });
});

describe('the filters of each tab', () => {
  const all = { ...NO_FILTERS, city: 'Porto', type: 'videos', when: 'today', sort: 'helpful', category: 'agriculture', housing: true, payMin: 1200 } as const;

  it('each tab keeps only its own filters', () => {
    expect(relevantFilters('posts', all)).toEqual({ ...NO_FILTERS, city: 'Porto', type: 'videos', when: 'today', sort: 'helpful' });
    expect(relevantFilters('people', all)).toEqual({ ...NO_FILTERS, city: 'Porto' });
    expect(relevantFilters('jobs', all)).toEqual({ ...NO_FILTERS, city: 'Porto', category: 'agriculture', housing: true, payMin: 1200 });
    expect(relevantFilters('services', all)).toEqual({ ...NO_FILTERS, city: 'Porto' }); // "agriculture" is not a service type
    expect(relevantFilters('top', all)).toEqual(NO_FILTERS);
    expect(relevantFilters('groups', all)).toEqual(NO_FILTERS);
  });

  it('a job type is dropped on the Services tab and a service type on the Jobs tab', () => {
    expect(relevantFilters('services', { ...NO_FILTERS, category: 'plumber' }).category).toBe('plumber');
    expect(relevantFilters('jobs', { ...NO_FILTERS, category: 'plumber' }).category).toBeUndefined();
  });

  it('lists the filters that are on, in a fixed order, for the chips', () => {
    expect(activeFilters('posts', all).map((f) => f.key)).toEqual(['city', 'type', 'when', 'sort']);
    expect(activeFilters('jobs', all)).toEqual([
      { key: 'city', value: 'Porto' },
      { key: 'category', value: 'agriculture' },
      { key: 'housing', value: 'yes' },
      { key: 'pay', value: '1200' },
    ]);
    expect(activeFilters('posts', NO_FILTERS)).toEqual([]);
    expect(activeFilters('top', all)).toEqual([]);
  });

  it('writes only the keys of its own tab, and removes a filter that is off', () => {
    expect(filterPatch('posts', { ...NO_FILTERS, type: 'photos' })).toEqual({ city: undefined, type: 'photos', when: undefined, sort: undefined });
    expect(filterPatch('jobs', { ...NO_FILTERS, housing: true, payMin: 800 })).toEqual({ city: undefined, category: undefined, housing: '1', pay: '800' });
    expect(filterPatch('top', all)).toEqual({});
    // The filters of the other tabs are not in the patch, so they are not lost.
    expect(Object.keys(filterPatch('people', all))).toEqual(['city']);
  });

  it('switching one filter off', () => {
    expect(clearOne('city')).toEqual({ city: undefined });
    expect(clearOne('pay')).toEqual({ pay: undefined });
    expect(clearOne('housing')).toEqual({ housing: undefined });
  });
});

describe('what the server is asked', () => {
  it('sends only the filters that are on', () => {
    expect(toPostFilters(NO_FILTERS)).toEqual({});
    expect(toPostFilters({ ...NO_FILTERS, city: 'Lisbon', type: 'photos', when: 'week', sort: 'helpful' })).toEqual({ city: 'Lisbon', type: 'photos', when: 'week', sort: 'helpful' });
    expect(toJobFilters(NO_FILTERS)).toEqual({});
    expect(toJobFilters({ ...NO_FILTERS, housing: true, payMin: 1000, category: 'delivery' })).toEqual({ housing: true, payMin: 1000, category: 'delivery' });
    expect(toServiceFilters({ ...NO_FILTERS, category: 'legal', city: 'Porto' })).toEqual({ category: 'legal', city: 'Porto' });
  });

  it('never sends a type of the wrong tab', () => {
    expect(toJobFilters({ ...NO_FILTERS, category: 'plumber' })).toEqual({});
    expect(toServiceFilters({ ...NO_FILTERS, category: 'agriculture' })).toEqual({});
  });
});
