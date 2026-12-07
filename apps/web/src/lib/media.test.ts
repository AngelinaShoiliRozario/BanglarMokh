import type { Media } from '@banglarmokh/contracts';
import { describe, expect, it } from 'vitest';
import { gridLayout, postImages, postVideo, ratioOf } from './media';

const wide = { width: 1200, height: 800 };
const tall = { width: 800, height: 1000 };
const square = { width: 1000, height: 1000 };
const unknown = { width: null, height: null };

describe('gridLayout', () => {
  it('draws nothing for no pictures', () => {
    expect(gridLayout([])).toBeNull();
  });

  it('shows one picture in its own shape, kept between 4:5 and about 2:1', () => {
    expect(gridLayout([wide])).toEqual({ kind: 'single', ratio: 1.5 });
    expect(gridLayout([square])).toEqual({ kind: 'single', ratio: 1 });
    expect(gridLayout([{ width: 400, height: 2000 }])).toEqual({ kind: 'single', ratio: 0.8 }); // a very tall picture is cut
    expect(gridLayout([{ width: 3000, height: 400 }])).toEqual({ kind: 'single', ratio: 1.91 }); // a very wide one too
    expect(gridLayout([unknown])).toEqual({ kind: 'single', ratio: 4 / 3 }); // an old picture without a size
  });

  it('stacks two wide pictures and puts two tall or square pictures side by side', () => {
    expect(gridLayout([wide, tall])).toEqual({ kind: 'two-stacked' });
    expect(gridLayout([tall, wide])).toEqual({ kind: 'two-side' });
    expect(gridLayout([square, square])).toEqual({ kind: 'two-side' });
    expect(gridLayout([unknown, unknown])).toEqual({ kind: 'two-stacked' });
  });

  it('puts the big picture on top for a wide first picture and on the left for a tall one (three pictures)', () => {
    expect(gridLayout([wide, tall, tall])).toEqual({ kind: 'three-top' });
    expect(gridLayout([tall, wide, wide])).toEqual({ kind: 'three-left' });
  });

  it('uses a 2 x 2 grid for four pictures', () => {
    expect(gridLayout([wide, wide, wide, wide])).toEqual({ kind: 'four' });
    expect(gridLayout([tall, tall, tall, tall])).toEqual({ kind: 'four' });
  });

  it('shows five tiles and counts the rest', () => {
    const many = (n: number) => Array.from({ length: n }, () => wide);
    expect(gridLayout(many(5))).toEqual({ kind: 'five', more: 0 });
    expect(gridLayout(many(6))).toEqual({ kind: 'five', more: 1 });
    expect(gridLayout(many(10))).toEqual({ kind: 'five', more: 5 });
  });
});

describe('media helpers', () => {
  const img = (url: string): Media => ({ type: 'image', url, durationSec: null, width: 10, height: 10 });
  const vid: Media = { type: 'video', url: 'v', durationSec: 4, width: null, height: null };

  it('splits pictures from the video and keeps the order', () => {
    expect(postImages([img('a'), img('b')]).map((m) => m.url)).toEqual(['a', 'b']);
    expect(postImages([vid])).toEqual([]);
    expect(postVideo([vid])).toBe(vid);
    expect(postVideo([img('a')])).toBeNull();
  });

  it('reads the shape of a picture', () => {
    expect(ratioOf(wide)).toBe(1.5);
    expect(ratioOf(undefined)).toBeCloseTo(1.333, 2);
  });
});
