import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RECENT, clearRecentSearches, forgetSearch, recentSearches, rememberSearch } from './recent-searches';

beforeEach(() => localStorage.clear());

describe('recent searches (only on this phone)', () => {
  it('keeps the newest first and each text once, ignoring capital letters', () => {
    rememberSearch('room');
    rememberSearch('#nif');
    rememberSearch('ROOM');
    expect(recentSearches()).toEqual(['ROOM', '#nif']);
  });

  it('tidies spaces and ignores texts that are too short', () => {
    rememberSearch('   plumber    in   Lisbon ');
    rememberSearch('a');
    rememberSearch('#a');
    rememberSearch('   ');
    expect(recentSearches()).toEqual(['plumber in Lisbon']);
  });

  it(`keeps at most ${MAX_RECENT}`, () => {
    for (let i = 0; i < 12; i++) rememberSearch(`word${i}`);
    expect(recentSearches()).toHaveLength(MAX_RECENT);
    expect(recentSearches()[0]).toBe('word11');
  });

  it('can forget one text and can clear everything (nothing is left in storage)', () => {
    rememberSearch('room');
    rememberSearch('job');
    expect(forgetSearch('room')).toEqual(['job']);
    clearRecentSearches();
    expect(recentSearches()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('survives damaged storage', () => {
    localStorage.setItem('bm_recent_searches', '{not json');
    expect(recentSearches()).toEqual([]);
    localStorage.setItem('bm_recent_searches', JSON.stringify({ a: 1 }));
    expect(recentSearches()).toEqual([]);
    localStorage.setItem('bm_recent_searches', JSON.stringify(['ok', 5, null, '', 'fine']));
    expect(recentSearches()).toEqual(['ok', 'fine']);
  });

  it('does nothing, without an error, when storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => rememberSearch('room')).not.toThrow();
    spy.mockRestore();
  });
});
