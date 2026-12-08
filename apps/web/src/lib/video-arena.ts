/**
 * Only one video plays at a time. Every video tells the arena how much of its box is on screen,
 * and the arena says which one may play. It starts when 60% of the box is visible.
 *
 * - A video that is playing keeps playing until it is less than 60% visible, unless another video is a lot more visible (20 points).
 * - A video that the person started with a tap ("forced") wins while at least 30% of it is visible.
 * - A video that may not start by itself (Data saver, slow network ...) is "not eligible" and is never picked.
 */
export const START_RATIO = 0.6;
const SWITCH_MARGIN = 0.2;
const FORCED_MIN_RATIO = 0.3;

export interface ArenaEntry {
  /** How much of the box is on screen, 0 to 1. */
  ratio: number;
  /** The top of the box on screen. When two are equally visible, the higher one wins. */
  top: number;
  eligible: boolean;
  forced: boolean;
}

const entries = new Map<string, ArenaEntry>();
const listeners = new Set<() => void>();
let active: string | null = null;

function pick(): string | null {
  const mayPlay = [...entries].filter(([, e]) => e.eligible && (e.forced ? e.ratio >= FORCED_MIN_RATIO : e.ratio >= START_RATIO));
  if (mayPlay.length === 0) return null;
  const forced = mayPlay.filter(([, e]) => e.forced);
  const pool = forced.length > 0 ? forced : mayPlay;
  let [bestId, best] = pool[0]!;
  for (const [id, e] of pool.slice(1)) {
    if (e.ratio > best.ratio + 0.001 || (Math.abs(e.ratio - best.ratio) <= 0.001 && e.top < best.top)) {
      bestId = id;
      best = e;
    }
  }
  // Stay with the video that is already playing unless another one is a lot more visible.
  const current = active ? pool.find(([id]) => id === active) : undefined;
  if (current && best.ratio < current[1].ratio + SWITCH_MARGIN) return current[0];
  return bestId;
}

function refresh() {
  const next = pick();
  if (next === active) return;
  active = next;
  for (const listener of [...listeners]) listener();
}

export const arena = {
  report(id: string, entry: ArenaEntry): void {
    entries.set(id, entry);
    refresh();
  },
  leave(id: string): void {
    entries.delete(id);
    refresh();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  active: (): string | null => active,
  /** For tests. */
  reset(): void {
    entries.clear();
    listeners.clear();
    active = null;
  },
};
