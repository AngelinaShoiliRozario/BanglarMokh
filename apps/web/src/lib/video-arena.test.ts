import { afterEach, describe, expect, it, vi } from 'vitest';
import { arena, type ArenaEntry } from './video-arena';

const entry = (ratio: number, over: Partial<ArenaEntry> = {}): ArenaEntry => ({ ratio, top: 0, eligible: true, forced: false, ...over });

afterEach(() => arena.reset());

describe('only one video plays at a time', () => {
  it('a video starts when 60% of its box is on screen, not before', () => {
    arena.report('a', entry(0.59));
    expect(arena.active()).toBeNull();
    arena.report('a', entry(0.6));
    expect(arena.active()).toBe('a');
    arena.report('a', entry(0.2));
    expect(arena.active()).toBeNull();
  });

  it('when two boxes are on screen, the one that is more visible plays', () => {
    arena.report('a', entry(0.7, { top: 0 }));
    arena.report('b', entry(0.95, { top: 300 }));
    expect(arena.active()).toBe('b');
  });

  it('the video that is already playing stays until another is a lot more visible', () => {
    arena.report('a', entry(0.7));
    expect(arena.active()).toBe('a');
    arena.report('b', entry(0.8, { top: 400 }));
    expect(arena.active()).toBe('a'); // only 10 points more: no flipping back and forth
    arena.report('b', entry(1, { top: 400 }));
    expect(arena.active()).toBe('b'); // 30 points more: the person is looking at b now
  });

  it('equally visible boxes: when the playing video leaves, the higher box takes over', () => {
    arena.report('first', entry(1, { top: 300 }));
    arena.report('low', entry(0.8, { top: 500 }));
    arena.report('high', entry(0.8, { top: 100 }));
    expect(arena.active()).toBe('first');
    arena.leave('first');
    expect(arena.active()).toBe('high');
  });

  it('a video that may not start by itself is never picked (Data saver, slow network, a finished video)', () => {
    arena.report('a', entry(1, { eligible: false }));
    expect(arena.active()).toBeNull();
    arena.report('b', entry(0.7));
    expect(arena.active()).toBe('b');
  });

  it('a video that the person started with a tap wins while at least 30% of it is on screen', () => {
    arena.report('auto', entry(1));
    arena.report('tapped', entry(0.35, { forced: true }));
    expect(arena.active()).toBe('tapped');
    arena.report('tapped', entry(0.2, { forced: true }));
    expect(arena.active()).toBe('auto');
  });

  it('a video that leaves the page frees its place', () => {
    arena.report('a', entry(1));
    arena.report('b', entry(0.7));
    expect(arena.active()).toBe('a');
    arena.leave('a');
    expect(arena.active()).toBe('b');
  });

  it('tells the listeners only when the choice really changes', () => {
    const listener = vi.fn();
    arena.subscribe(listener);
    arena.report('a', entry(0.7));
    arena.report('a', entry(0.75));
    arena.report('a', entry(0.8));
    expect(listener).toHaveBeenCalledTimes(1);
    arena.leave('a');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
