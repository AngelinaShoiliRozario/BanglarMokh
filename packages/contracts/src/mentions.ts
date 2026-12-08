/**
 * @mentions inside a comment (Change 4).
 * This file has NO imports on purpose, so the web app and the API can both use it
 * (import it as "@banglarmokh/contracts/mentions"). The rule of "what counts as a mention" lives here ONCE.
 *
 * A mention says: this person, and where their name sits in the comment text.
 * Example: the text is "Great video @Jannat Ara". The mention says: this user, start 12, length 11.
 * (12 letters come before the "@", and "@Jannat Ara" is 11 letters long.)
 *
 * THE PROBLEM TO WATCH: the server trims the text, so every place is counted on the TRIMMED text.
 * Places count UTF-16 units, the way JavaScript's String.slice counts. Bangla letters and their vowel signs are
 * single units too, so the same numbers come out on the phone and on the server.
 */

/** One comment can mention up to this many people (this stops alert spam). */
export const maxMentions = 5;

/** A mention as it is sent and stored: who, and where "@Name" starts and how long it is (the "@" is included). */
export interface MentionPlace {
  userId: string;
  start: number;
  length: number;
}

/** How a name looks inside a comment: "@" and then the exact name. */
export const mentionText = (name: string): string => `@${name}`;

/**
 * A letter, a vowel sign or other mark, a digit, or "_". Bangla vowel signs are marks, so they count as part of a word.
 * (Same idea as the tag rule: a word is made of these, never of spaces or punctuation.)
 */
const WORD_CHAR = /[\p{L}\p{M}\p{N}_]/u;

/** Does the text start with a letter, mark, digit or "_"? */
export const startsWithWordChar = (s: string): boolean => {
  const first = s.codePointAt(0);
  return first !== undefined && WORD_CHAR.test(String.fromCodePoint(first));
};

/** Does the text end with a letter, mark, digit or "_"? */
export const endsWithWordChar = (s: string): boolean => {
  // The last whole character: an emoji or a rare letter takes two units, so look at the last two.
  const last = Array.from(s.slice(-2)).pop();
  return last !== undefined && WORD_CHAR.test(last);
};

/** Is the place a whole number inside the text? (Used before slicing, so a bad number can never slice something odd.) */
function placeFits(text: string, place: { start: number; length: number }): boolean {
  return Number.isInteger(place.start) && Number.isInteger(place.length) && place.start >= 0 && place.length >= 1 && place.start + place.length <= text.length;
}

/**
 * Is "@" + this name really written at this place?
 * It must match letter for letter, the "@" must start a word, and the name must end a word.
 * So "x@Rafi Ahmed" (looks like an email) and "@Rafi Ahmedabad" are NOT mentions of Rafi Ahmed.
 */
export function isMentionAt(text: string, place: { start: number; length: number }, name: string): boolean {
  const wanted = mentionText(name);
  if (!placeFits(text, place) || place.length !== wanted.length) return false;
  if (text.slice(place.start, place.start + place.length) !== wanted) return false;
  return !endsWithWordChar(text.slice(0, place.start)) && !startsWithWordChar(text.slice(place.start + place.length));
}

/** Keeps the mentions in text order and drops any that overlaps an earlier one. */
export function withoutOverlaps<T extends { start: number; length: number }>(places: readonly T[]): T[] {
  const sorted = [...places].sort((a, b) => a.start - b.start || b.length - a.length);
  const kept: T[] = [];
  let end = 0;
  for (const p of sorted) {
    if (p.start < end) continue;
    kept.push(p);
    end = p.start + p.length;
  }
  return kept;
}
