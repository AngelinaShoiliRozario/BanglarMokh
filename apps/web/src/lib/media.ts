import type { Media } from '@banglarmokh/contracts';

/** The pictures of a post, in the order the author chose. A post has up to ten pictures, or one video. */
export const postImages = (media: readonly Media[]): Media[] => media.filter((m) => m.type === 'image');
export const postVideo = (media: readonly Media[]): Media | null => media.find((m) => m.type === 'video') ?? null;

interface Size {
  width: number | null;
  height: number | null;
}

/** width / height of a picture. 4:3 when we do not know the size (very old pictures). */
export function ratioOf(m: Size | undefined): number {
  return m && m.width && m.height ? m.width / m.height : 4 / 3;
}

/** A picture that is clearly wider than tall. */
const isWide = (m: Size | undefined) => ratioOf(m) >= 1.15;

/** One picture is shown with its own shape, but never taller than 5:4 or wider than about 2:1 (like Facebook). */
export const SINGLE_MIN_RATIO = 0.8;
export const SINGLE_MAX_RATIO = 1.91;

/** How many pictures the grid draws. More than this show "+N" on the last one. */
export const GRID_MAX_TILES = 5;

/**
 * Which photo-grid layout to use. This is the one place that decides it, so it is easy to test.
 *   1       one picture, its own shape
 *   2       two wide pictures sit on top of each other; two tall or square ones sit side by side
 *   3       a wide first picture is big on top with two below; a tall first picture is big on the left with two on the right
 *   4       a 2 x 2 grid
 *   5 or more   two on top, three below, and "+N" on the last one when there are more than five
 */
export type GridLayout =
  | { kind: 'single'; ratio: number }
  | { kind: 'two-stacked' }
  | { kind: 'two-side' }
  | { kind: 'three-top' }
  | { kind: 'three-left' }
  | { kind: 'four' }
  | { kind: 'five'; more: number };

export function gridLayout(items: readonly Size[]): GridLayout | null {
  const n = items.length;
  if (n === 0) return null;
  const first = items[0];
  if (n === 1) return { kind: 'single', ratio: Math.min(SINGLE_MAX_RATIO, Math.max(SINGLE_MIN_RATIO, ratioOf(first))) };
  if (n === 2) return isWide(first) ? { kind: 'two-stacked' } : { kind: 'two-side' };
  if (n === 3) return isWide(first) ? { kind: 'three-top' } : { kind: 'three-left' };
  if (n === 4) return { kind: 'four' };
  return { kind: 'five', more: n - GRID_MAX_TILES };
}

/**
 * The shape of the video box in the feed: the video's own shape, but never taller than 4:5 or wider than about 2:1, like a single photo.
 * So a phone video (9:16) gets a 4:5 box, and the full 9:16 shows when the person taps it. Before the size is known we use 4:5,
 * because most videos are filmed upright on a phone.
 */
export const UNKNOWN_VIDEO_RATIO = SINGLE_MIN_RATIO;
export function videoRatio(v: Size | null | undefined): number {
  if (!v || !v.width || !v.height) return UNKNOWN_VIDEO_RATIO;
  const layout = gridLayout([v]);
  return layout?.kind === 'single' ? layout.ratio : UNKNOWN_VIDEO_RATIO;
}
