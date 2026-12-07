import type { Reply } from '@banglarmokh/contracts';
import { describe, expect, it } from 'vitest';
import { ancestorIds, buildThreads, replyCount, sortReplies } from './replies';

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

describe('buildThreads', () => {
  const node = (id: string, createdAt: string, parentId: string | null = null, over: Partial<Reply> = {}): Reply =>
    ({ id, createdAt, parentId, depth: parentId ? 1 : 0, isSolution: false, helpfulCount: 0, ...over }) as Reply;

  const top1 = node('top1', '2026-12-01T10:00:00.000Z');
  const top2 = node('top2', '2026-12-01T11:00:00.000Z', null, { helpfulCount: 9 });
  const a = node('a', '2026-12-01T12:30:00.000Z', 'top1');
  const b = node('b', '2026-12-01T12:00:00.000Z', 'top1');
  const aa = node('aa', '2026-12-01T13:00:00.000Z', 'a');

  it('puts replies under their comment, oldest reply first, at every level', () => {
    const threads = buildThreads([aa, a, top2, b, top1], false);
    expect(threads.map((t) => t.reply.id)).toEqual(['top1', 'top2']);
    expect(threads[0]!.children.map((t) => t.reply.id)).toEqual(['b', 'a']);
    expect(threads[0]!.children[1]!.children.map((t) => t.reply.id)).toEqual(['aa']);
    expect(threads[1]!.children).toEqual([]);
  });

  it('sorts the top level of a question by helpfulness, but never the replies under an answer', () => {
    const threads = buildThreads([top1, top2, a, b], true);
    expect(threads.map((t) => t.reply.id)).toEqual(['top2', 'top1']);
    expect(threads[1]!.children.map((t) => t.reply.id)).toEqual(['b', 'a']);
  });

  it('leaves out a reply whose comment is missing, instead of showing it in the wrong place', () => {
    const lost = node('lost', '2026-12-01T14:00:00.000Z', 'gone');
    expect(buildThreads([top1, lost], false).map((t) => t.reply.id)).toEqual(['top1']);
  });

  it('survives a broken list where two comments point at each other', () => {
    const x = node('x', '2026-12-01T10:00:00.000Z', 'y');
    const y = node('y', '2026-12-01T10:01:00.000Z', 'x');
    expect(buildThreads([x, y], false)).toEqual([]);
  });

  it('counts the replies of a thread at every level', () => {
    const [first, second] = buildThreads([top1, top2, a, b, aa], false);
    expect(replyCount(first!)).toBe(3);
    expect(replyCount(second!)).toBe(0);
  });

  it('lists a comment and everything above it', () => {
    expect(ancestorIds([top1, a, aa], 'aa')).toEqual(['aa', 'a', 'top1']);
    expect(ancestorIds([top1], 'top1')).toEqual(['top1']);
    expect(ancestorIds([top1], 'missing')).toEqual([]);
  });
});
