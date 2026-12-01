import type { Reply } from '@banglarmokh/contracts';
import { describe, expect, it } from 'vitest';
import { sortReplies } from './replies';

const reply = (id: string, createdAt: string, over: Partial<Pick<Reply, 'isSolution' | 'helpfulCount'>> = {}): Reply => ({ id, createdAt, isSolution: false, helpfulCount: 0, ...over }) as Reply;

const a = reply('a', '2026-12-01T10:00:00.000Z', { helpfulCount: 1 });
const b = reply('b', '2026-12-01T11:00:00.000Z', { helpfulCount: 5 });
const c = reply('c', '2026-12-01T12:00:00.000Z', { isSolution: true });
const d = reply('d', '2026-12-01T09:00:00.000Z', { helpfulCount: 5 });

describe('sortReplies', () => {
  it('keeps plain comments oldest first', () => {
    expect(sortReplies([c, a, b, d], false).map((r) => r.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('puts the solution first, then the most helpful, then the oldest, in a help post', () => {
    expect(sortReplies([a, b, c, d], true).map((r) => r.id)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('does not change the list it was given', () => {
    const list = [b, a];
    sortReplies(list, false);
    expect(list.map((r) => r.id)).toEqual(['b', 'a']);
  });
});
