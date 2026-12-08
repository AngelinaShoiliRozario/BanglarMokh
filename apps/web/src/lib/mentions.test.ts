import { describe, expect, it } from 'vitest';
import { activeMention, insertMention, locateMentions, shiftMentions, splitMentions, type PickedMention } from './mentions';

/** Two ids that look like real ones (the web app only links to ids that are real UUIDs). */
const RAFI = { id: '11111111-1111-4111-8111-111111111111', name: 'Rafi Ahmed' };
const JANNAT = { id: '22222222-2222-4222-8222-222222222222', name: 'Jannat Ara' };
const JOAO = { id: '33333333-3333-4333-8333-333333333333', name: 'João Pereira' };
// Bangla: "রফিক আহমেদ". The vowel signs are separate marks that belong to the word.
const BANGLA = { id: '44444444-4444-4444-8444-444444444444', name: 'রফিক আহমেদ' };

const picked = (user: { id: string; name: string }, start: number): PickedMention => ({ user, start, length: user.name.length + 1 });

describe('activeMention (when does the list open?)', () => {
  it('opens on a lone @ with an empty word', () => {
    expect(activeMention('@', 1)).toEqual({ start: 0, query: '' });
    expect(activeMention('Hello @', 7)).toEqual({ start: 6, query: '' });
  });

  it('gives what was typed after the @', () => {
    expect(activeMention('Hello @Raf', 10)).toEqual({ start: 6, query: 'Raf' });
  });

  it('keeps open for the second word of a name, up to four words', () => {
    expect(activeMention('@Rafi Ah', 8)).toEqual({ start: 0, query: 'Rafi Ah' });
    expect(activeMention('@Mohammad Abdul Karim Chowdhury', 32)).toEqual({ start: 0, query: 'Mohammad Abdul Karim Chowdhury' });
    // A fifth word is a sentence, not a name.
    expect(activeMention('@a b c d e', 10)).toBeNull();
  });

  it('does not open for an email address or a word that has an @ inside', () => {
    expect(activeMention('write to rafi@site', 18)).toBeNull();
    expect(activeMention('rafi@', 5)).toBeNull();
    // Bangla letters count as letters too.
    expect(activeMention('রফিক@ab', 7)).toBeNull();
  });

  it('opens after punctuation and after a new line', () => {
    expect(activeMention('(@Ra', 4)).toEqual({ start: 1, query: 'Ra' });
    expect(activeMention('Thanks,@Ra', 10)).toEqual({ start: 7, query: 'Ra' });
  });

  it('closes when the @ is followed by a space, two spaces or a long text', () => {
    expect(activeMention('@ hello', 7)).toBeNull();
    expect(activeMention('@Rafi  Ahmed', 12)).toBeNull();
    expect(activeMention(`@${'a'.repeat(31)}`, 32)).toBeNull();
    expect(activeMention(`@${'a'.repeat(30)}`, 31)).toEqual({ start: 0, query: 'a'.repeat(30) });
  });

  it('only looks at the text before the cursor', () => {
    expect(activeMention('Hi @Rafi and more', 7)).toEqual({ start: 3, query: 'Raf' });
    expect(activeMention('Hi @Rafi and more', 2)).toBeNull();
  });

  it('works with Bangla and Portuguese names', () => {
    const bangla = 'ধন্যবাদ @রফি';
    expect(activeMention(bangla, bangla.length)).toEqual({ start: bangla.indexOf('@'), query: 'রফি' });
    expect(activeMention('Obrigado @João', 'Obrigado @João'.length)).toEqual({ start: 9, query: 'João' });
  });

  it('does not open on a name that is already picked', () => {
    const text = 'Hi @Rafi Ahmed';
    expect(activeMention(text, text.length, [picked(RAFI, 3)])).toBeNull();
    // After the person changes the name, the pick is gone and the list opens again.
    expect(activeMention(text, text.length, [])).toEqual({ start: 3, query: 'Rafi Ahmed' });
  });

  it('keeps a bad cursor position safe', () => {
    expect(activeMention('@Raf', -5)).toBeNull();
    expect(activeMention('@Raf', 999)).toEqual({ start: 0, query: 'Raf' });
  });
});

describe('insertMention (the person tapped a name)', () => {
  it('replaces what was typed with @Name and a space, and puts the cursor after it', () => {
    const text = 'Hi @Raf';
    const active = activeMention(text, text.length)!;
    const done = insertMention(text, active, text.length, RAFI, [])!;
    expect(done.text).toBe('Hi @Rafi Ahmed ');
    expect(done.caret).toBe('Hi @Rafi Ahmed '.length);
    expect(done.picked).toEqual([{ user: RAFI, start: 3, length: 11 }]);
  });

  it('does not add a second space when one is already there', () => {
    const text = 'Hi @Raf there';
    const active = activeMention(text, 7)!;
    const done = insertMention(text, active, 7, RAFI, [])!;
    expect(done.text).toBe('Hi @Rafi Ahmed there');
    expect(done.caret).toBe('Hi @Rafi Ahmed '.length);
  });

  it('moves the mentions that come after it', () => {
    // "@J and @R": the second one is chosen first, then the writer goes back and picks the first one.
    const text = '@J and @Rafi Ahmed';
    const active = activeMention(text, 2)!;
    const done = insertMention(text, active, 2, JANNAT, [picked(RAFI, 7)])!;
    expect(done.text).toBe('@Jannat Ara and @Rafi Ahmed');
    expect(done.picked.map((p) => p.user.id)).toEqual([JANNAT.id, RAFI.id]);
    for (const p of done.picked) expect(done.text.slice(p.start, p.start + p.length)).toBe(`@${p.user.name}`);
  });

  it('refuses when the text would be longer than the limit', () => {
    const text = `${'a'.repeat(990)} @R`;
    const active = activeMention(text, text.length)!;
    expect(insertMention(text, active, text.length, RAFI, [], 1000)).toBeNull();
    expect(insertMention(text, active, text.length, RAFI, [], 2000)).not.toBeNull();
  });

  it('works for Bangla and Portuguese names', () => {
    const bn = insertMention('@র', { start: 0, query: 'র' }, 2, BANGLA, [])!;
    expect(bn.text).toBe('@রফিক আহমেদ ');
    expect(bn.picked[0]).toEqual({ user: BANGLA, start: 0, length: BANGLA.name.length + 1 });
    const pt = insertMention('Olá @Jo', { start: 4, query: 'Jo' }, 7, JOAO, [])!;
    expect(pt.text).toBe('Olá @João Pereira ');
  });
});

describe('shiftMentions (the writer keeps typing)', () => {
  const text = 'Hi @Rafi Ahmed thanks';
  const one = [picked(RAFI, 3)];

  it('keeps a mention when the writer types after it', () => {
    expect(shiftMentions(one, text, `${text}!`, text.length + 1)).toEqual(one);
  });

  it('moves a mention when the writer types before it', () => {
    const next = 'Oh Hi @Rafi Ahmed thanks';
    const moved = shiftMentions(one, text, next, 3);
    expect(moved).toEqual([{ user: RAFI, start: 6, length: 11 }]);
    expect(next.slice(moved[0]!.start, moved[0]!.start + moved[0]!.length)).toBe('@Rafi Ahmed');
  });

  it('moves a mention when the writer deletes before it', () => {
    const next = 'i @Rafi Ahmed thanks';
    const moved = shiftMentions(one, text, next, 0);
    expect(moved).toEqual([{ user: RAFI, start: 2, length: 11 }]);
    expect(next.slice(2, 13)).toBe('@Rafi Ahmed');
  });

  it('drops a mention when the writer changes a letter of the name', () => {
    expect(shiftMentions(one, text, 'Hi @Rafi Ahmd thanks', 12)).toEqual([]);
    expect(shiftMentions(one, text, 'Hi @Rafi Ahmedx thanks', 15)).toEqual(one); // still in the list; the final check drops it
  });

  it('drops a mention when the writer removes the @', () => {
    expect(shiftMentions(one, text, 'Hi Rafi Ahmed thanks', 3)).toEqual([]);
  });

  it('knows a letter typed right before an @ is not inside the mention', () => {
    // The same text can come from two edits. The cursor tells which one happened.
    const small = [picked({ id: RAFI.id, name: 'A' }, 0)];
    expect(shiftMentions(small, '@A', '@@A', 1)).toEqual([{ user: { id: RAFI.id, name: 'A' }, start: 1, length: 2 }]);
  });

  it('handles a paste that replaces everything', () => {
    expect(shiftMentions(one, text, 'something else', 14)).toEqual([]);
  });

  it('does nothing when the text is the same', () => {
    expect(shiftMentions(one, text, text, 5)).toEqual(one);
  });

  it('keeps Bangla mentions in the right place', () => {
    const before = `ধন্যবাদ @${BANGLA.name}`;
    const list = [picked(BANGLA, before.indexOf('@'))];
    const added = 'আরও ';
    const after = `${added}${before}`;
    const moved = shiftMentions(list, before, after, added.length);
    expect(after.slice(moved[0]!.start, moved[0]!.start + moved[0]!.length)).toBe(`@${BANGLA.name}`);
  });
});

describe('locateMentions (what is sent to the server)', () => {
  it('counts places on the trimmed text', () => {
    const text = '   Hi @Rafi Ahmed   ';
    expect(locateMentions(text, [picked(RAFI, 6)])).toEqual([{ userId: RAFI.id, start: 3, length: 11 }]);
  });

  it('drops a mention that is not written exactly any more', () => {
    expect(locateMentions('Hi @Rafi Ahmedx', [picked(RAFI, 3)])).toEqual([]);
    expect(locateMentions('Hi @rafi Ahmed', [picked(RAFI, 3)])).toEqual([]);
    expect(locateMentions('Hi Rafi Ahmed', [picked(RAFI, 3)])).toEqual([]);
    expect(locateMentions('Hirafi@Rafi Ahmed', [picked(RAFI, 6)])).toEqual([]);
  });

  it('puts mentions in text order and drops overlaps', () => {
    const text = '@Jannat Ara and @Rafi Ahmed';
    const places = locateMentions(text, [picked(RAFI, 16), picked(JANNAT, 0)]);
    expect(places.map((p) => p.userId)).toEqual([JANNAT.id, RAFI.id]);
    // The same person twice at the same place counts once.
    expect(locateMentions('@Rafi Ahmed', [picked(RAFI, 0), picked(RAFI, 0)])).toHaveLength(1);
    // A pick whose name is not written at its place is dropped.
    expect(locateMentions('@Rafi Ahmed', [picked(RAFI, 0), picked(JANNAT, 0)])).toHaveLength(1);
  });

  it('sends at most five mentions', () => {
    const names = ['Anika One', 'Anika Two', 'Anika Six', 'Anika Four', 'Anika Five', 'Anika Nine'];
    const people = names.map((name, i) => ({ id: `0000000${i}-0000-4000-8000-000000000000`, name }));
    let text = '';
    const list: PickedMention[] = [];
    for (const person of people) {
      list.push(picked(person, text.length));
      text += `@${person.name} `;
    }
    expect(locateMentions(text, list)).toHaveLength(5);
  });

  it('works with Bangla, Portuguese and a name that ends at the end of the text', () => {
    expect(locateMentions(`@${BANGLA.name}`, [picked(BANGLA, 0)])).toEqual([{ userId: BANGLA.id, start: 0, length: BANGLA.name.length + 1 }]);
    expect(locateMentions(`Olá @${JOAO.name}, tudo bem?`, [picked(JOAO, 4)])).toHaveLength(1);
  });

  it('never throws for a bad place', () => {
    expect(locateMentions('hi', [{ user: RAFI, start: -3, length: 99 }])).toEqual([]);
    expect(locateMentions('hi', [{ user: RAFI, start: Number.NaN, length: 3 }])).toEqual([]);
  });
});

describe('splitMentions (drawing a comment)', () => {
  it('cuts the text into plain parts and mentions', () => {
    const text = 'Great @Rafi Ahmed, thanks';
    expect(splitMentions(text, [{ userId: RAFI.id, start: 6, length: 11 }])).toEqual([
      { text: 'Great ' },
      { text: '@Rafi Ahmed', userId: RAFI.id },
      { text: ', thanks' },
    ]);
  });

  it('returns the whole text when there are no mentions', () => {
    expect(splitMentions('Hello', [])).toEqual([{ text: 'Hello' }]);
    expect(splitMentions('', [])).toEqual([]);
  });

  it('handles a mention at the very start and at the very end', () => {
    expect(splitMentions('@Rafi Ahmed', [{ userId: RAFI.id, start: 0, length: 11 }])).toEqual([{ text: '@Rafi Ahmed', userId: RAFI.id }]);
  });

  it('ignores a place that does not fit, does not start with @, or has a bad id', () => {
    const text = 'Great @Rafi Ahmed';
    expect(splitMentions(text, [{ userId: RAFI.id, start: 6, length: 99 }])).toEqual([{ text }]);
    expect(splitMentions(text, [{ userId: RAFI.id, start: 7, length: 5 }])).toEqual([{ text }]);
    expect(splitMentions(text, [{ userId: '../../admin', start: 6, length: 11 }])).toEqual([{ text }]);
    expect(splitMentions(text, [{ userId: RAFI.id, start: -1, length: 4 }])).toEqual([{ text }]);
    expect(splitMentions(text, [{ userId: RAFI.id, start: 6.5, length: 4 }])).toEqual([{ text }]);
  });

  it('ignores overlaps, keeping the first', () => {
    const text = '@Rafi Ahmed';
    const out = splitMentions(text, [
      { userId: RAFI.id, start: 0, length: 11 },
      { userId: JANNAT.id, start: 0, length: 5 },
    ]);
    expect(out).toEqual([{ text: '@Rafi Ahmed', userId: RAFI.id }]);
  });

  it('keeps the text exactly: joining the parts gives the original, for any mentions', () => {
    const text = 'ধন্যবাদ @রফিক আহমেদ, আপনার জন্য! 🙏 @Jannat Ara';
    const bnStart = text.indexOf('@রফিক');
    const jStart = text.indexOf('@Jannat');
    const parts = splitMentions(text, [
      { userId: BANGLA.id, start: bnStart, length: 1 + BANGLA.name.length },
      { userId: JANNAT.id, start: jStart, length: 11 },
    ]);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.filter((p) => p.userId)).toHaveLength(2);
  });
});
