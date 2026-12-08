import { endsWithWordChar, isMentionAt, maxMentions, mentionText, withoutOverlaps, type MentionPlace } from '@banglarmokh/contracts/mentions';

/**
 * @mentions on the phone (Change 4). The rule of what a mention is lives in the shared file `contracts/mentions`;
 * this file is the writer's side: when the list of people opens, what happens when one is picked, how the picks
 * move while the writer keeps typing, and how a comment is cut into plain text and mentions to draw it.
 *
 * Example: the writer types "Thanks @Raf". The list opens for "Raf". They tap "Rafi Ahmed". The box now says
 * "Thanks @Rafi Ahmed " and remembers: this person, starting at 7, 11 letters long.
 * When the comment is sent, the app checks once more that "@Rafi Ahmed" is still written there, letter for letter.
 * If the writer changed the name, it is just text and nobody gets an alert.
 */

/** The person who is picked: only what is needed to write the name and to point the alert at them. */
export interface MentionUser {
  id: string;
  name: string;
}

/** A person picked from the list, and where their "@Name" sits in the box right now (the "@" is part of it). */
export interface PickedMention {
  user: MentionUser;
  start: number;
  length: number;
}

/** The "@" the cursor is in: where it starts and what was typed after it. */
export interface ActiveMention {
  start: number;
  query: string;
}

/** The server accepts at most 30 letters of a search (see `mentionSuggestionsQuerySchema`). */
export const MAX_QUERY = 30;
/** A name can have a few words ("Mohammad Abdul Karim Chowdhury"). A fifth word is a sentence, not a name. */
const MAX_WORDS = 4;

/**
 * Is the cursor inside an "@word" that is not finished? Then the list of people should open for what follows the "@".
 * It does not open for an email address ("rafi@site"), for "@ " (a lone @), for two spaces in a row, or when a pick
 * already stands exactly there (the name is finished).
 */
export function activeMention(text: string, caret: number, picked: readonly Pick<PickedMention, 'start'>[] = []): ActiveMention | null {
  const end = Math.min(Math.max(0, caret), text.length);
  const before = text.slice(0, end);
  const at = before.lastIndexOf('@');
  if (at === -1) return null;
  // "name@site" is an email address, not a mention.
  if (endsWithWordChar(before.slice(0, at))) return null;
  if (picked.some((p) => p.start === at)) return null;
  const query = before.slice(at + 1);
  if (query.length > MAX_QUERY) return null;
  if (/^\s/u.test(query) || /\s{2,}|[\r\n\t]/u.test(query)) return null;
  if (query.split(' ').length > MAX_WORDS) return null;
  return { start: at, query };
}

/** The part of the text that did not change at the end: the longest tail of `before` that is the same as `after` from the cursor on. */
function untouchedTail(before: string, after: string, caret: number | undefined): number | null {
  if (caret === undefined || !Number.isInteger(caret) || caret < 0 || caret > after.length) return null;
  const tail = after.length - caret;
  if (tail > before.length) return null;
  return before.slice(before.length - tail) === after.slice(caret) ? tail : null;
}

function commonPrefix(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a.charCodeAt(i) === b.charCodeAt(i)) i += 1;
  return i;
}

function commonSuffix(a: string, b: string, limit: number): number {
  let i = 0;
  while (i < limit && a.charCodeAt(a.length - 1 - i) === b.charCodeAt(b.length - 1 - i)) i += 1;
  return i;
}

/**
 * The text of the box changed from `before` to `after`. Moves the picks that sit after the change, and drops a pick when the
 * change touched its name (a letter typed inside it, the "@" removed, a paste over it). A letter typed right behind the name
 * keeps the pick; the final check before sending then notices that the name no longer ends a word and drops it.
 * `caret` is where the cursor is after the change. It tells apart two edits that give the same text (typing "@" before or
 * inside "@A"). Without it the change is found by comparing the two texts.
 */
export function shiftMentions<T extends { start: number; length: number }>(picked: readonly T[], before: string, after: string, caret?: number): T[] {
  if (before === after || picked.length === 0) return [...picked];
  const tail = untouchedTail(before, after, caret);
  let prefix: number;
  let suffix: number;
  if (tail !== null) {
    suffix = tail;
    prefix = commonPrefix(before.slice(0, before.length - suffix), after.slice(0, (caret ?? after.length)));
  } else {
    prefix = commonPrefix(before, after);
    suffix = commonSuffix(before, after, Math.min(before.length, after.length) - prefix);
  }
  const removed = before.length - prefix - suffix;
  const added = after.length - prefix - suffix;
  const delta = added - removed;
  const out: T[] = [];
  for (const p of picked) {
    if (p.start + p.length <= prefix) out.push(p);
    else if (p.start >= prefix + removed) out.push({ ...p, start: p.start + delta });
    // Otherwise the change touched the name: it is plain text from now on.
  }
  return out;
}

export interface Inserted {
  text: string;
  /** Where the cursor goes: right after "@Name ". */
  caret: number;
  picked: PickedMention[];
}

/**
 * The writer tapped a name in the list: "@Raf" becomes "@Rafi Ahmed " (one space after it, unless one is already there).
 * Returns null when the text would become longer than `limit` letters, so the box never gets a comment the server refuses.
 */
export function insertMention(text: string, active: ActiveMention, caret: number, user: MentionUser, picked: readonly PickedMention[], limit = 1000): Inserted | null {
  const end = Math.min(Math.max(active.start, caret), text.length);
  const tail = text.slice(end);
  const label = mentionText(user.name);
  const space = /^\s/u.test(tail) ? '' : ' ';
  const next = `${text.slice(0, active.start)}${label}${space}${tail}`;
  if (next.length > limit) return null;
  const newCaret = active.start + label.length + 1;
  const moved = shiftMentions(picked, text, next, newCaret);
  const all = [...moved, { user, start: active.start, length: label.length }].sort((a, b) => a.start - b.start);
  return { text: next, caret: newCaret, picked: all };
}

/**
 * What is sent with the comment. The server trims the text and counts places on the trimmed text, so this does the same.
 * Only picks that are still written exactly ("@" + the name, starting and ending a word) are sent, at most five,
 * in text order, without overlaps. Everything else is plain text.
 */
export function locateMentions(text: string, picked: readonly PickedMention[]): MentionPlace[] {
  const trimmed = text.trim();
  const lead = text.length - text.trimStart().length;
  const valid = picked
    .map((p) => ({ userId: p.user.id, name: p.user.name, start: p.start - lead, length: p.length }))
    .filter((p) => isMentionAt(trimmed, p, p.name));
  return withoutOverlaps(valid)
    .slice(0, maxMentions)
    .map(({ userId, start, length }) => ({ userId, start, length }));
}

/** A piece of a comment: plain text, or a mention (with the person it points to). */
export interface Segment {
  text: string;
  userId?: string;
}

/** Ids from our own server are UUIDs. A link is built only from one, so a broken answer can never point the app somewhere else. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Cuts a comment into plain text and mentions to draw it. A place that does not fit the text, does not start with "@",
 * overlaps another one, or has an id that is not a UUID is ignored, so the text is never lost and never changed:
 * joining the pieces always gives back the original text.
 */
export function splitMentions(text: string, mentions: readonly { userId: string; start: number; length: number }[]): Segment[] {
  const usable = withoutOverlaps(
    mentions.filter(
      (m) => UUID.test(m.userId) && Number.isInteger(m.start) && Number.isInteger(m.length) && m.start >= 0 && m.length >= 2 && m.start + m.length <= text.length && text[m.start] === '@',
    ),
  );
  const out: Segment[] = [];
  let at = 0;
  for (const m of usable) {
    if (m.start > at) out.push({ text: text.slice(at, m.start) });
    out.push({ text: text.slice(m.start, m.start + m.length), userId: m.userId });
    at = m.start + m.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
