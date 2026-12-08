/**
 * When may a video start by itself? (Change 3.) One small function with no screen in it, so every rule is easy to test.
 *
 *   Never          never.
 *   Data saver     never, whatever the person chose. (A phone in Data saver mode asked us to use less data.)
 *   Slow network   never (2G and 3G speeds).
 *   Always         yes.
 *   Wi-Fi only     yes only when the phone says it is on Wi-Fi or a cable. A phone that cannot tell us (iPhones cannot) waits for a tap.
 *   Less motion    a person who asked their phone for less movement gets no moving video by itself, unless they chose "Always".
 */
export type AutoplayChoice = 'wifi' | 'always' | 'never';
export const AUTOPLAY_CHOICES: readonly AutoplayChoice[] = ['wifi', 'always', 'never'];
export const DEFAULT_AUTOPLAY: AutoplayChoice = 'wifi';

/** What the phone tells us about its connection (the Network Information API). Many phones tell only a part of it, or nothing. */
export interface ConnectionInfo {
  saveData?: boolean;
  effectiveType?: string;
  type?: string;
}

const SLOW = new Set(['slow-2g', '2g', '3g']);
/** Connections that do not use the person's mobile data plan. */
const UNMETERED = new Set(['wifi', 'ethernet']);

export function readConnection(): ConnectionInfo | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const c = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
  return c ? { saveData: c.saveData, effectiveType: c.effectiveType, type: c.type } : undefined;
}

export function autoplayAllowed(choice: AutoplayChoice, connection: ConnectionInfo | undefined, reducedMotion: boolean): boolean {
  if (choice === 'never') return false;
  if (connection?.saveData) return false;
  if (connection?.effectiveType && SLOW.has(connection.effectiveType)) return false;
  if (choice === 'always') return true;
  if (reducedMotion) return false;
  return !!connection?.type && UNMETERED.has(connection.type);
}
