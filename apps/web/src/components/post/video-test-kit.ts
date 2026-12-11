import type { Post } from '@banglarmokh/contracts';
import { act } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * Helpers for tests of videos. jsdom has no IntersectionObserver and does not play video, so this file gives the tests
 * a pretend observer (the test says how much of a box is on screen) and counts which <video> elements are playing.
 */
export class FakeObserver {
  static all: FakeObserver[] = [];
  elements = new Set<Element>();
  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeObserver.all.push(this);
  }
  observe(el: Element) {
    this.elements.add(el);
  }
  unobserve(el: Element) {
    this.elements.delete(el);
  }
  disconnect() {
    this.elements.clear();
    FakeObserver.all = FakeObserver.all.filter((o) => o !== this);
  }
  takeRecords() {
    return [];
  }

  /**
   * Tell every observer of this box how much of it is on screen. `near` is for a box just below the screen.
   * A real browser tells the observers one after the other, and the screen can be redrawn in between. `only` does the same in a test:
   * 'watch' tells only the observer that measures the box, 'preload' only the one that asks "is the box near the screen?".
   */
  static show(el: Element, ratio: number, options: { top?: number; near?: boolean; only?: 'watch' | 'preload' } = {}) {
    const box = 400;
    act(() => {
      for (const o of [...FakeObserver.all]) {
        if (!o.elements.has(el)) continue;
        const isPreload = o.options?.rootMargin !== undefined;
        if ((options.only === 'watch' && isPreload) || (options.only === 'preload' && !isPreload)) continue;
        const entry = {
          target: el,
          isIntersecting: options.near ?? ratio > 0,
          intersectionRatio: ratio,
          boundingClientRect: { height: box, top: options.top ?? 0 },
          intersectionRect: { height: box * ratio },
          rootBounds: { height: 800 },
          time: 0,
        } as unknown as IntersectionObserverEntry;
        o.callback([entry], o as unknown as IntersectionObserver);
      }
    });
  }
}

export function installObserver() {
  FakeObserver.all = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
}

/**
 * Which <video> elements play right now, and how many times play() was called. Like a real browser, play() makes `paused` false
 * and sends the "play" event, and pause() sends "pause". Call `restore()` after the test.
 */
export function spyOnPlayback() {
  const playing = new Set<HTMLMediaElement>();
  const original = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'paused');
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
    configurable: true,
    get(this: HTMLMediaElement) {
      return !playing.has(this);
    },
  });
  const plays = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    if (!playing.has(this)) {
      playing.add(this);
      this.dispatchEvent(new Event('play'));
    }
    return Promise.resolve();
  });
  const pauses = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (playing.delete(this)) this.dispatchEvent(new Event('pause'));
  });
  /** The video reaches its end: it stops by itself and says "ended". */
  const finish = (el: HTMLMediaElement) => {
    act(() => {
      playing.delete(el);
      Object.defineProperty(el, 'ended', { configurable: true, value: true });
      el.dispatchEvent(new Event('pause'));
      el.dispatchEvent(new Event('ended'));
    });
  };
  const restore = () => {
    if (original) Object.defineProperty(HTMLMediaElement.prototype, 'paused', original);
    else delete (HTMLMediaElement.prototype as unknown as Record<string, unknown>).paused;
  };
  return { playing, plays, pauses, finish, restore };
}

/** What the phone says about its connection. Pass undefined for a phone that says nothing (an iPhone). */
export function setConnection(info: { type?: string; effectiveType?: string; saveData?: boolean } | undefined) {
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    value: info ? { addEventListener() {}, removeEventListener() {}, ...info } : undefined,
  });
}

export const videoFile = (n: number) => `/uploads/${String(n).padStart(32, 'b')}.mp4`;

export function videoPost(over: Partial<Post> = {}, media: Partial<Post['media'][number]> = {}): Post {
  return {
    id: 'post-0000001',
    kind: 'post',
    text: 'A short video',
    topic: null,
    tags: [],
    audience: 'public',
    group: null,
    city: 'Lisbon',
    author: { id: 'person-0009', name: 'Sumaiya Akter', avatarUrl: null, city: 'Lisbon' },
    media: [{ type: 'video', url: videoFile(1), durationSec: 12, width: 720, height: 1280, ...media }],
    likeCount: 0,
    replyCount: 0,
    shareCount: 0,
    viewCount: 0,
    solved: false,
    solution: null,
    viewer: { liked: false, saved: false, following: false },
    createdAt: new Date().toISOString(),
    ...over,
  };
}
