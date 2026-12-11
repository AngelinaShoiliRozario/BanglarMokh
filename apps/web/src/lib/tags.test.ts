import { describe, expect, it } from 'vitest';
import { joinTags, maxTags, readTypedTag, tagForOldTopic, tagFromParam, tagsInText, hashLabel, tagQuery } from './tags';

/** Real Bangla words, built from code points so no editor or tool can change them: ঘর (room), কাজ (work), বাংলা (Bangla). */
const word = (...points: number[]) => String.fromCodePoint(...points);
const GHOR = word(0x998, 0x9b0);
const KAJ = word(0x995, 0x9be, 0x99c);
const BANGLA = word(0x9ac, 0x9be, 0x982, 0x9b2, 0x9be);

describe('tags in a text', () => {
  it('finds English, Portuguese and Bangla tags, each once, in the order written', () => {
    const tags = tagsInText(`Need a #Room near Colombo, also #${GHOR} and #${KAJ}, #room again, #${BANGLA} classes, #habitação`);
    expect(tags.map((t) => t.name)).toEqual(['room', GHOR, KAJ, BANGLA, 'habitação']);
  });

  it('keeps the word as it was first written as the label, and the lower-case form as the name', () => {
    expect(tagsInText('#Room and #ROOM')).toEqual([{ name: 'room', label: 'Room' }]);
  });

  it('does not cut a Bangla word at a vowel sign, and does not need an English keyboard', () => {
    // /#\w+/ finds nothing here, /#\p{L}+/u would give only the first letter or two.
    expect(tagsInText(`#${BANGLA}`)).toEqual([{ name: BANGLA, label: BANGLA }]);
  });

  it('is not fooled by C#, a web address, an e-mail, a phone number or one letter', () => {
    expect(tagsInText('I know C# well')).toEqual([]);
    expect(tagsInText('see https://x.example/page#section')).toEqual([]);
    expect(tagsInText('mail me #ab@x.com')).toEqual([]);
    expect(tagsInText('call #351912345678')).toEqual([]);
    expect(tagsInText('#a')).toEqual([]);
    expect(tagsInText('no hash here')).toEqual([]);
  });
});

describe('a word typed in the Tags box', () => {
  const none = new Set<string>();

  it('accepts a usable tag and turns it into the standard form', () => {
    expect(readTypedTag('#Room', none)).toEqual({ ok: true, tag: { name: 'room', label: 'Room' } });
    expect(readTypedTag(GHOR, none)).toEqual({ ok: true, tag: { name: GHOR, label: GHOR } });
  });

  it.each([
    ['a', 'too_short'],
    ['x'.repeat(31), 'too_long'],
    ['a b', 'bad_chars'],
    ['hi!', 'bad_chars'],
    ['1234567', 'digits'],
    ['a@b', 'bad_chars'],
    ['porn', 'blocked'],
    ['Fake_Visa', 'blocked'],
  ] as const)('refuses %s', (raw, reason) => {
    expect(readTypedTag(raw, none)).toEqual({ ok: false, reason });
  });

  it('says "duplicate" for a tag the post already has (even only in the text, even in other letters)', () => {
    expect(readTypedTag('ROOM', new Set(['room']))).toEqual({ ok: false, reason: 'duplicate' });
  });

  it(`says "full" when the post already has ${maxTags} tags`, () => {
    const taken = new Set(['a1', 'b2', 'c3', 'd4', 'e5']);
    expect(taken.size).toBe(maxTags);
    expect(readTypedTag('another', taken)).toEqual({ ok: false, reason: 'full' });
  });
});

describe('the Tags box and the text together', () => {
  it('counts a tag once even when it is both in the box and in the text', () => {
    const joined = joinTags([{ name: 'room', label: 'room' }], 'Looking for a #room and a #job');
    expect(joined.all.map((t) => t.name)).toEqual(['room', 'job']);
    expect(joined.chosen.map((t) => t.name)).toEqual(['room']);
    expect(joined.fromText.map((t) => t.name)).toEqual(['job']);
    expect([...joined.names]).toEqual(['room', 'job']);
  });

  it('has nothing for a text without "#"', () => {
    expect(joinTags([], 'plain words').all).toEqual([]);
  });
});

describe('old topics and addresses', () => {
  it('maps the six old topics to tags', () => {
    expect(tagForOldTopic('housing')).toBe('room');
    expect(tagForOldTopic('papers')).toBe('papers');
    expect(tagForOldTopic('work')).toBe('job');
    expect(tagForOldTopic('health')).toBe('health');
    expect(tagForOldTopic('language')).toBe('language');
    expect(tagForOldTopic('other')).toBeNull();
    expect(tagForOldTopic('nonsense')).toBeNull();
    expect(tagForOldTopic('constructor')).toBeNull(); // not a property of our own list
    expect(tagForOldTopic(null)).toBeNull();
  });

  it('reads a tag from an address only when it is usable', () => {
    expect(tagFromParam('NIF')).toEqual({ name: 'nif', label: 'NIF' });
    expect(tagFromParam('x')).toBeNull();
    expect(tagFromParam('porn')).toBeNull();
    expect(tagFromParam(null)).toBeNull();
  });

  it('writes tags for the screen and for the search box', () => {
    expect(hashLabel({ label: 'Room' })).toBe('#Room');
    expect(tagQuery('room')).toBe('#room');
  });
});
