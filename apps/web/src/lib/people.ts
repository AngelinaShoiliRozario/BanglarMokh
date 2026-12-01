/**
 * Small helpers that give every person a stable look without storing anything:
 * the same user id always gets the same colour and the same initials.
 */

/** Complete class names on purpose: Tailwind only keeps classes it can read as whole words. */
export const TONES = [
  'bg-tone-0-bg text-tone-0-fg',
  'bg-tone-1-bg text-tone-1-fg',
  'bg-tone-2-bg text-tone-2-fg',
  'bg-tone-3-bg text-tone-3-fg',
  'bg-tone-4-bg text-tone-4-fg',
  'bg-tone-5-bg text-tone-5-fg',
] as const;

/** Only the text colour of each tone (for names above group messages). Whole class names, as above. */
export const TONE_TEXT = ['text-tone-0-fg', 'text-tone-1-fg', 'text-tone-2-fg', 'text-tone-3-fg', 'text-tone-4-fg', 'text-tone-5-fg'] as const;

/** FNV-1a hash of the id, reduced to 0..5. */
export function toneIndex(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % TONES.length;
}

export function toneClass(id: string): string {
  return TONES[toneIndex(id)] ?? TONES[0];
}

export function toneTextClass(id: string): string {
  return TONE_TEXT[toneIndex(id)] ?? TONE_TEXT[0];
}

/** Used by groups: the API sends a tone number 0..5 directly. */
export function toneClassByNumber(n: number): string {
  return TONES[((n % TONES.length) + TONES.length) % TONES.length] ?? TONES[0];
}

const segmenter: { segment: (s: string) => Iterable<{ segment: string }> } | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

function firstLetters(word: string, count: number): string {
  const parts = segmenter ? Array.from(segmenter.segment(word), (s) => s.segment) : Array.from(word);
  return parts.slice(0, count).join('');
}

/** "Rafi Ahmed" -> "RA", "Rafi" -> "Ra". Works for Bangla letters too (whole letters, never half a letter). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return firstLetters(words[0] ?? '', 2).toUpperCase();
  const last = words[words.length - 1] ?? '';
  return (firstLetters(words[0] ?? '', 1) + firstLetters(last, 1)).toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
