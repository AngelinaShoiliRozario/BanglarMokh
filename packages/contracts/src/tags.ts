/**
 * Hashtags (Change 5). The rule of "what is a tag" lives here ONCE, for the web app and the API.
 * This file has NO imports on purpose, so both can use it (import it as "@banglarmokh/contracts/tags").
 *
 * A tag is a word after the # sign, like #room, #nif, #aima or #job. Tags can be in Bangla, English or Portuguese:
 * #ঘর and #room are two different tags. Capital letters do not matter: #Room, #room and #ROOM are one tag.
 *
 * THE BANGLA TRAP. Many tag finders break Bangla words:
 *   /#\w+/              finds no Bangla at all (\w means only a-z, 0-9 and _)
 *   /#\p{L}+/u          cuts the word at every vowel sign (a vowel sign like "া" is a MARK, not a letter)
 *   /#[\p{L}\p{M}\p{N}_]{2,30}/gu   is the right rule: letters, marks (vowel signs), digits and "_"
 * And every tag is turned into ONE standard form with normalize('NFC'), because the same Bangla letter can be typed in two ways
 * (for example "ড়" can be one letter or "ড" + a dot sign). Test words: ঘর, কাজ, বাংলা.
 */

/** A post can have up to this many tags. */
export const maxTags = 5;
export const minTagLength = 2;
export const maxTagLength = 30;

/** The right rule from the report, for a tag that is already in its standard form. */
export const tagShape = /^[\p{L}\p{M}\p{N}_]{2,30}$/u;

/**
 * The tags to offer when nobody has used many yet (these come after the tags people really use).
 * They are the things new arrivals ask about first.
 */
export const defaultTagSuggestions = ['nif', 'aima', 'room', 'job', 'health', 'papers', 'language'] as const;

/**
 * Words that can never be a tag. They are the things we do not want a page for: adult content, and the words scammers use to sell
 * fake visas and fake papers to people who are new here. The server can add more words with TAG_BLOCKLIST (a comma-separated list),
 * and staff can hide any single tag later (a tag with 3 reports from trusted accounts is hidden by itself).
 */
export const blockedTagWords: readonly string[] = [
  'porn',
  'porno',
  'xxx',
  'sex',
  'nude',
  'nudes',
  'escort',
  'fakevisa',
  'buyvisa',
  'sellvisa',
  'visa4sale',
  'fakepapers',
  'fakedocs',
  'fakedocuments',
  'fakecontract',
  'buycontract',
  'sellcontract',
];

/** Zero-width joiners are used inside some Bangla words. They are allowed while reading the text, and removed from the tag. */
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

/** One standard form: no "#", no invisible characters, NFC, lower case. "#Room" and "ROOM" both become "room". */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#/, '')
    .replace(INVISIBLE, '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFC'); // lower-casing can, for a few letters, give a form that is not NFC any more
}

export type TagProblem = 'too_short' | 'too_long' | 'bad_chars' | 'digits' | 'blocked';

export type TagCheck = { ok: true; name: string; label: string } | { ok: false; reason: TagProblem };

/**
 * Is this a usable tag? Returns its standard name and its label (the word as it was written, without "#" and invisible characters).
 *  - 2 to 30 characters, with letters, marks (Bangla vowel signs), digits and "_" only
 *  - never 7 or more digits in a row (that can be a phone number), never an "@" (that can be an e-mail)
 *  - never only "_" signs, and never a blocked word
 * `extraBlocked` is the list the server adds from its own settings.
 */
export function checkTag(raw: string, extraBlocked: readonly string[] = []): TagCheck {
  const label = raw.trim().replace(/^#/, '').replace(INVISIBLE, '').normalize('NFC');
  const name = normalizeTag(raw);
  if (name.length === 0) return { ok: false, reason: 'too_short' };
  if ([...name].length < minTagLength) return { ok: false, reason: 'too_short' };
  if ([...name].length > maxTagLength) return { ok: false, reason: 'too_long' };
  if (!tagShape.test(name) || !/[\p{L}\p{N}]/u.test(name)) return { ok: false, reason: 'bad_chars' };
  // Digits of any script: "০১২৩৪৫৬৭" is a phone number too.
  if (/\p{Nd}{7,}/u.test(name)) return { ok: false, reason: 'digits' };
  const plain = name.replace(/[_\p{Nd}]/gu, '');
  if (isBlockedWord(name, extraBlocked) || (plain !== name && isBlockedWord(plain, extraBlocked))) return { ok: false, reason: 'blocked' };
  return { ok: true, name, label };
}

function isBlockedWord(name: string, extra: readonly string[]): boolean {
  return blockedTagWords.includes(name) || extra.includes(name);
}

/** One tag found in a text. `start` is the place of the "#" and `end` the place after the last letter (UTF-16 units, like String.slice). */
export interface TagPlace {
  name: string;
  label: string;
  start: number;
  end: number;
}

/**
 * Before a "#" must come the start of the text, a space or a punctuation sign. It must NOT come after a letter, a digit or "_" ("C#", "abc#def"),
 * and not after "&", "#", "/" or "\" (a web address, a "##" line, an HTML sign). The tag is the run of word characters after the "#";
 * a run that is too long, has 7 digits in a row, or is followed by "@" is not a tag at all (it is never cut short).
 */
const TAG_IN_TEXT = /(^|[^\p{L}\p{M}\p{N}_&#/\\])#([\p{L}\p{M}\p{N}_\u200C\u200D]+)(?![\p{L}\p{M}\p{N}_\u200C\u200D@])/gu;

/** Every usable tag in the text, with its place, in text order. A tag that appears twice is listed twice (it is a link both times). */
export function tagPlaces(text: string, extraBlocked: readonly string[] = []): TagPlace[] {
  const places: TagPlace[] = [];
  for (const m of text.matchAll(TAG_IN_TEXT)) {
    const found = checkTag(m[2]!, extraBlocked);
    if (!found.ok) continue;
    const start = (m.index ?? 0) + m[1]!.length;
    places.push({ name: found.name, label: found.label, start, end: start + 1 + m[2]!.length });
  }
  return places;
}

/** Tags written in the text that are blocked words. The server refuses such a post, so the person learns why it did not work. */
export function blockedTagsIn(text: string, extraBlocked: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(TAG_IN_TEXT)) {
    const found = checkTag(m[2]!, extraBlocked);
    if (!found.ok && found.reason === 'blocked') out.push(normalizeTag(m[2]!));
  }
  return [...new Set(out)];
}

/** The standard names of the tags in a text, each once, in the order they first appear. */
export function findTags(text: string, extraBlocked: readonly string[] = []): string[] {
  return [...new Set(tagPlaces(text, extraBlocked).map((p) => p.name))];
}

/**
 * A text split into plain pieces and tags, so the screen can draw each tag as a green link (React text, never HTML).
 * The pieces together are exactly the text.
 */
export type TagSegment = { kind: 'text'; text: string } | { kind: 'tag'; text: string; name: string };

export function splitTags(text: string, extraBlocked: readonly string[] = []): TagSegment[] {
  const out: TagSegment[] = [];
  let at = 0;
  for (const p of tagPlaces(text, extraBlocked)) {
    if (p.start > at) out.push({ kind: 'text', text: text.slice(at, p.start) });
    out.push({ kind: 'tag', text: text.slice(p.start, p.end), name: p.name });
    at = p.end;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

/** Is this search text a tag search ("#room")? Returns the standard name, or null when it is not a tag search or not a usable tag. */
export function asTagQuery(q: string): { name: string } | null {
  const t = q.trim();
  if (!t.startsWith('#')) return null;
  const found = checkTag(t);
  return found.ok ? { name: found.name } : null;
}
