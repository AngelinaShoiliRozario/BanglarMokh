import { asTagQuery, blockedTagsIn, checkTag, findTags, maxTagLength, normalizeTag, splitTags, tagPlaces } from '@banglarmokh/contracts/tags';
import { describe, expect, it } from 'vitest';

/**
 * The ONE rule of "what is a tag" (packages/contracts/src/tags.ts). The web app and the server both use it.
 * The words are built from code points, so a file editor cannot change them by accident:
 *   GHOR = ঘর (house), KAJ = কাজ (work), BANGLA = বাংলা (the language).
 */
const cp = (...n: number[]) => String.fromCodePoint(...n);
const GHOR = cp(0x0998, 0x09b0);
const KAJ = cp(0x0995, 0x09be, 0x099c);
const BANGLA = cp(0x09ac, 0x09be, 0x0982, 0x09b2, 0x09be);
/** "বাড়ি" (home) typed the two ways a keyboard can type the letter ড়: one letter, or ড + a dot sign. */
const BARI_ONE_LETTER = cp(0x09ac, 0x09be, 0x09dc, 0x09bf);
const BARI_TWO_PARTS = cp(0x09ac, 0x09be, 0x09a1, 0x09bc, 0x09bf);
const ZWNJ = cp(0x200c);

describe('Bangla tags are never cut', () => {
  it('finds whole Bangla words, vowel signs and all', () => {
    expect(findTags(`#${GHOR} and #${KAJ} and #${BANGLA}`)).toEqual([GHOR, KAJ, BANGLA]);
    // Each one has a vowel sign or a joined sign. A rule of only \p{L} would cut the word at the sign.
    expect(checkTag(`#${BANGLA}`)).toEqual({ ok: true, name: BANGLA, label: BANGLA });
  });

  it('turns the two ways of typing the same letter into one tag', () => {
    expect(BARI_ONE_LETTER).not.toBe(BARI_TWO_PARTS); // really different as typed
    const a = checkTag(`#${BARI_ONE_LETTER}`);
    const b = checkTag(`#${BARI_TWO_PARTS}`);
    expect(a.ok && b.ok && a.name === b.name).toBe(true);
  });

  it('stops a Bangla tag at the Bangla full stop and at punctuation', () => {
    const full = cp(0x0964); // ।
    expect(findTags(`#${GHOR}${full} #${KAJ},`)).toEqual([GHOR, KAJ]);
    expect(tagPlaces(`#${GHOR}${full}`)[0]).toMatchObject({ name: GHOR, start: 0, end: 1 + [...GHOR].length });
  });

  it('keeps a joiner or non-joiner out of the name but allows it inside the word', () => {
    expect(checkTag(`#ab${ZWNJ}c`)).toEqual({ ok: true, name: 'abc', label: 'abc' });
    expect(findTags(`x #ab${ZWNJ}c y`)).toEqual(['abc']);
  });
});

describe('English and Portuguese tags', () => {
  it('ignores capital letters but remembers the first way it was written', () => {
    expect(checkTag('#Room')).toEqual({ ok: true, name: 'room', label: 'Room' });
    expect(findTags('#Room #room #ROOM')).toEqual(['room']);
  });

  it('keeps accents (a tag is the word, exactly)', () => {
    expect(normalizeTag('#Ação')).toBe('ação');
    expect(findTags('muita #Ação aqui')).toEqual(['ação']);
  });

  it('lets a number-only tag through when it is short', () => {
    expect(findTags('#2024 #123456')).toEqual(['2024', '123456']);
  });

  it('stops a tag at emoji and at punctuation, and finds it at the start and at the end', () => {
    expect(findTags('#room🔥 and (#job) and #nif.')).toEqual(['room', 'job', 'nif']);
    expect(tagPlaces('hi #room!')[0]).toMatchObject({ name: 'room', start: 3, end: 8 });
    expect(findTags('#job')).toEqual(['job']);
  });
});

describe('what is NOT a tag', () => {
  it.each([
    ['C#', 'a "#" after a letter'],
    ['abc#def', 'a "#" in the middle of a word'],
    ['see https://example.com/#top', 'a web address'],
    ['&#123;', 'an HTML sign'],
    ['## heading', 'two # signs'],
    ['#', 'a lone #'],
    ['#a', 'one letter'],
    ['#_', 'only an underscore'],
    ['#___', 'only underscores'],
    ['#1234567', '7 digits can be a phone number'],
    [`#${cp(0x09e6, 0x09e7, 0x09ed, 0x09e7, 0x09e8, 0x09e9, 0x09ea, 0x09eb, 0x09ec)}`, 'Bangla digits can be a phone number too'],
    ['#room@example.com', 'followed by @ (an e-mail)'],
    [`#${'a'.repeat(maxTagLength + 1)}`, 'too long (it is never cut short)'],
  ])('%s is not a tag (%s)', (text) => {
    expect(findTags(text)).toEqual([]);
  });

  it('gives the reason when asked about one word', () => {
    expect(checkTag('a')).toEqual({ ok: false, reason: 'too_short' });
    expect(checkTag('a'.repeat(31))).toEqual({ ok: false, reason: 'too_long' });
    expect(checkTag('no spaces')).toEqual({ ok: false, reason: 'bad_chars' });
    expect(checkTag('room!')).toEqual({ ok: false, reason: 'bad_chars' });
    expect(checkTag('0171234567')).toEqual({ ok: false, reason: 'digits' });
    expect(checkTag('')).toEqual({ ok: false, reason: 'too_short' });
  });
});

describe('blocked words', () => {
  it('blocks the built-in words, with or without digits, underscores and capitals', () => {
    for (const w of ['porn', 'XXX', 'Escort', 'fakevisa', 'fakevisa2', 'fake_visa', 'porn_', 'buyvisa99']) {
      const c = checkTag(w);
      expect(c.ok, w).toBe(false);
    }
  });

  it('also blocks the words the server adds', () => {
    expect(checkTag('scamword').ok).toBe(true);
    expect(checkTag('scamword', ['scamword'])).toEqual({ ok: false, reason: 'blocked' });
    expect(checkTag('scamword9', ['scamword'])).toEqual({ ok: false, reason: 'blocked' });
  });

  it('finds blocked words written inside a text, so the server can say why a post was refused', () => {
    expect(blockedTagsIn('hello #XXX and #room and #escort')).toEqual(['xxx', 'escort']);
    expect(findTags('hello #XXX and #room')).toEqual(['room']);
    expect(blockedTagsIn('nothing here')).toEqual([]);
  });
});

describe('splitting a text into pieces', () => {
  it('gives pieces that put together are exactly the text', () => {
    for (const text of [`salam #${GHOR} and #room, #job!`, 'no tags at all', '#job', 'a #b c', `${KAJ} #${KAJ}`, '']) {
      expect(splitTags(text).map((s) => s.text).join('')).toBe(text);
    }
  });

  it('marks the tag pieces with their standard name', () => {
    expect(splitTags('look #Room!')).toEqual([
      { kind: 'text', text: 'look ' },
      { kind: 'tag', text: '#Room', name: 'room' },
      { kind: 'text', text: '!' },
    ]);
  });
});

describe('a search that is a tag search', () => {
  it('knows "#room" but not "room"', () => {
    expect(asTagQuery('#room')).toEqual({ name: 'room' });
    expect(asTagQuery('  #Room ')).toEqual({ name: 'room' });
    expect(asTagQuery('room')).toBeNull();
    expect(asTagQuery('#a')).toBeNull();
    expect(asTagQuery('#porn')).toBeNull();
    expect(asTagQuery(`#${GHOR}`)).toEqual({ name: GHOR });
  });
});
