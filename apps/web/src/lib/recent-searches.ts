/**
 * Recent searches stay ON THIS PHONE ONLY (localStorage). They are never sent to the server, and the person can clear them with one button.
 * They are also cleared when the person logs out, so the next person on a shared phone does not see them.
 * Storage can be blocked (private mode): then everything here quietly does nothing.
 */
const KEY = 'bm_recent_searches';
export const MAX_RECENT = 8;

function readAll(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const data: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(data)) return [];
    return data.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function writeAll(list: string[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export const recentSearches = (): string[] => readAll();

/** Remembers a search (newest first, each text once, ignoring capital letters; at most 8). Texts shorter than 2 letters are not kept. */
export function rememberSearch(text: string): string[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  if ([...clean.replace(/^#/, '')].length < 2) return readAll();
  const next = [clean, ...readAll().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT);
  writeAll(next);
  return next;
}

export function forgetSearch(text: string): string[] {
  const next = readAll().filter((x) => x !== text);
  writeAll(next);
  return next;
}

export function clearRecentSearches(): void {
  writeAll([]);
}
