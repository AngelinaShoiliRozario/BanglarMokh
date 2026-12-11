import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, signUp, unique, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const cp = (...n: number[]) => String.fromCodePoint(...n);
const GHOR = cp(0x0998, 0x09b0); // ঘর
const BARI_ONE_LETTER = cp(0x09ac, 0x09be, 0x09dc, 0x09bf); // বাড়ি with one letter ড়
const BARI_TWO_PARTS = cp(0x09ac, 0x09be, 0x09a1, 0x09bc, 0x09bf); // বাড়ি with ড + a dot sign

const mk = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Hello', ...body });
const names = (post: { tags: Array<{ name: string }> }) => post.tags.map((x) => x.name);
const feedIds = async (p: Person, query: string) => ((await p.call('GET', `/v1/feed?${query}`)).json.items as Array<{ id: string }>).map((x) => x.id);

describe('tags on a new post', () => {
  it('collects typed tags, then tags written in the text, then the old topic, each once and in this order', async () => {
    const a = await signUp(t);
    const u = unique();
    const res = await mk(a, { text: `Need a #Room${u} near the centre #job${u}`, tags: [`nif${u}`, `ROOM${u}`], topic: 'housing' });
    expect(res.status).toBe(201);
    expect(res.json.tags).toEqual([
      { name: `nif${u}`, label: `nif${u}` },
      { name: `room${u}`, label: `ROOM${u}` }, // the first way it was written wins, here the typed one
      { name: `job${u}`, label: `job${u}` },
      { name: 'housing', label: 'housing' },
    ]);
    expect(res.json.topic).toBe('housing'); // the old field stays for old apps
    // The same post, read again (the tags are saved with it, not guessed again)
    expect((await a.call('GET', `/v1/posts/${res.json.id}`)).json.tags).toEqual(res.json.tags);
  });

  it('a tag keeps the way it was FIRST written, whoever writes it later', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const u = unique();
    expect((await mk(a, { tags: [`Lisboa${u}`] })).json.tags[0].label).toBe(`Lisboa${u}`);
    const later = await mk(b, { tags: [`LISBOA${u}`] });
    expect(later.json.tags).toEqual([{ name: `lisboa${u}`, label: `Lisboa${u}` }]);
  });

  it('allows 5 tags and refuses 6, counting the ones written in the text and the old topic', async () => {
    const a = await signUp(t);
    const u = unique();
    const five = ['a1', 'b2', 'c3', 'd4', 'e5'].map((x) => `${x}${u}`);
    expect((await mk(a, { tags: five })).status).toBe(201);
    expect((await mk(a, { tags: [...five, `f6${u}`] })).status).toBe(400); // more than 5 typed
    const mixed = await mk(a, { text: `#x1${u} #x2${u} #x3${u}`, tags: [`y1${u}`, `y2${u}`], topic: 'housing' }); // 6 different
    expect(mixed.status).toBe(400);
    const same = await mk(a, { text: `#x1${u} #x2${u}`, tags: [`x1${u}`, `x2${u}`, `z${u}`, `w${u}`, `v${u}`] }); // 5 different (2 repeated)
    expect(same.status).toBe(201);
  });

  it('refuses a tag that is not usable, with a clear reason', async () => {
    const a = await signUp(t);
    for (const tag of ['a', 'two words', 'room!', '0171234567', 'x'.repeat(40)]) {
      expect((await mk(a, { tags: [tag] })).status, tag).toBe(400);
    }
    const blocked = await mk(a, { tags: ['porn'] });
    expect(blocked.status).toBe(400); // the shared rule already knows the built-in blocked words
    const inText = await mk(a, { text: 'selling #fakevisa today' });
    expect(inText.status).toBe(422);
    expect(inText.json.error.code).toBe('blocked_tag');
  });

  it('a question for help needs at least one tag (typed, written in the text, or the old topic)', async () => {
    const a = await signUp(t);
    const u = unique();
    expect((await mk(a, { kind: 'help', text: 'How do I get a NIF?' })).status).toBe(400);
    expect((await mk(a, { kind: 'help', text: 'How do I get a NIF?', tags: [`nif${u}`] })).status).toBe(201);
    expect((await mk(a, { kind: 'help', text: `How do I get a #nif${u}?` })).status).toBe(201);
    expect((await mk(a, { kind: 'help', text: 'How do I get a NIF?', topic: 'papers' })).status).toBe(201); // an old app
  });

  it('the server can add more blocked words with TAG_BLOCKLIST', async () => {
    const strict = await createTestApp({ TAG_BLOCKLIST: ' ScamWord , other ' });
    try {
      const a = await signUp(strict);
      expect((await mk(a, { tags: ['scamword'] })).status).toBe(422);
      expect((await mk(a, { text: 'look #SCAMWORD2' })).status).toBe(422);
      expect((await mk(a, { tags: ['fine'] })).status).toBe(201);
    } finally {
      await strict.close();
    }
  });

  it('never adds a tag to a post that was refused', async () => {
    const a = await signUp(t);
    const u = unique();
    expect((await mk(a, { text: 'Card 4111 1111 1111 1111', tags: [`ghost${u}`] })).status).toBe(422);
    expect((await a.call('GET', `/v1/tags/suggest?q=ghost${u}`)).json.items).toEqual([]);
  });
});

describe('Bangla tags', () => {
  it('saves the whole word and finds it again, in the text and typed', async () => {
    const a = await signUp(t);
    const typed = await mk(a, { tags: [GHOR] });
    expect(typed.status).toBe(201);
    expect(names(typed.json)).toEqual([GHOR]);
    const inText = await mk(a, { text: `আমার #${GHOR} দরকার` });
    expect(names(inText.json)).toEqual([GHOR]);
    const ids = await feedIds(a, `tag=${encodeURIComponent(GHOR)}`);
    expect(ids).toContain(typed.json.id);
    expect(ids).toContain(inText.json.id);
  });

  it('two ways of typing the same letter are ONE tag', async () => {
    const a = await signUp(t);
    const one = await mk(a, { tags: [BARI_ONE_LETTER] });
    const two = await mk(a, { text: `#${BARI_TWO_PARTS}` });
    expect(names(one.json)).toEqual(names(two.json));
    const ids = await feedIds(a, `tag=${encodeURIComponent(BARI_ONE_LETTER)}`);
    expect(ids).toEqual(expect.arrayContaining([one.json.id, two.json.id]));
    expect(await feedIds(a, `tag=${encodeURIComponent('#' + BARI_TWO_PARTS)}`)).toEqual(ids); // with a # and the other way too
  });
});

describe('the feed by tag', () => {
  it('shows only posts with the tag, ignores capital letters and a leading #', async () => {
    const a = await signUp(t);
    const u = unique();
    const withTag = await mk(a, { tags: [`Room${u}`] });
    const without = await mk(a, { text: 'nothing here' });
    for (const q of [`room${u}`, `ROOM${u}`, `%23Room${u}`]) {
      const ids = await feedIds(a, `tag=${q}`);
      expect(ids, q).toContain(withTag.json.id);
      expect(ids, q).not.toContain(without.json.id);
    }
  });

  it('an old link ?topic=housing finds posts with that tag, old and new', async () => {
    const a = await signUp(t);
    const p = await mk(a, { text: 'a flat', topic: 'housing' });
    const q = await mk(a, { text: 'my #housing question' });
    const other = await mk(a, { text: 'something else', topic: 'health' });
    const ids = await feedIds(a, 'topic=housing');
    expect(ids).toEqual(expect.arrayContaining([p.json.id, q.json.id]));
    expect(ids).not.toContain(other.json.id);
  });

  it('a bad tag in the link is refused, never "show everything"', async () => {
    const a = await signUp(t);
    expect((await a.call('GET', '/v1/feed?tag=a')).status).toBe(400);
    expect((await a.call('GET', `/v1/feed?tag=${encodeURIComponent('two words')}`)).status).toBe(400);
  });

  it('a friends-only post with a tag is found by friends, not by strangers', async () => {
    const author = await signUp(t);
    const friend = await signUp(t);
    const stranger = await signUp(t);
    await befriend(author, friend);
    const u = unique();
    const post = await mk(author, { audience: 'friends', tags: [`secret${u}`] });
    expect(await feedIds(friend, `tag=secret${u}`)).toEqual([post.json.id]);
    expect(await feedIds(stranger, `tag=secret${u}`)).toEqual([]);
  });
});

describe('what to offer while typing', () => {
  it('lists the tags of PUBLIC posts, most used first, and filters by what was typed', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const u = unique();
    await mk(a, { tags: [`zq${u}aa`, `zq${u}bb`] });
    await mk(b, { tags: [`zq${u}bb`] });
    await mk(a, { tags: [`zq${u}bb`, `other${u}`] });
    const res = await a.call('GET', `/v1/tags/suggest?q=${encodeURIComponent('#ZQ' + u)}`);
    expect(res.status).toBe(200);
    expect(res.json.items).toEqual([
      { name: `zq${u}bb`, label: `zq${u}bb`, posts: 3 },
      { name: `zq${u}aa`, label: `zq${u}aa`, posts: 1 },
    ]);
  });

  it('never counts or lists a tag that only friends-only or group posts use', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const u = unique();
    await mk(a, { audience: 'friends', tags: [`hidden${u}`] });
    await mk(a, { tags: [`shown${u}`] });
    await mk(a, { audience: 'friends', tags: [`shown${u}`] });
    expect((await b.call('GET', `/v1/tags/suggest?q=hidden${u}`)).json.items).toEqual([]);
    expect((await b.call('GET', `/v1/tags/suggest?q=shown${u}`)).json.items).toEqual([{ name: `shown${u}`, label: `shown${u}`, posts: 1 }]); // 1, not 2
  });

  it('a hidden tag is never offered, and a tag of a post that was deleted is not counted', async () => {
    const a = await signUp(t);
    const u = unique();
    const post = await mk(a, { tags: [`gone${u}`] });
    expect((await a.call('GET', `/v1/tags/suggest?q=gone${u}`)).json.items).toHaveLength(1);
    expect((await a.call('DELETE', `/v1/posts/${post.json.id}`)).status).toBe(200);
    expect((await a.call('GET', `/v1/tags/suggest?q=gone${u}`)).json.items).toEqual([]);
  });

  it('signs that mean something in a database search match nothing, and everything stays empty', async () => {
    const a = await signUp(t);
    await mk(a, { tags: [`plain${unique()}`] });
    for (const q of ['%', '_', '\\', 'a%', '%25', 'x y', "x'; DROP TABLE tags;--"]) {
      const res = await a.call('GET', `/v1/tags/suggest?q=${encodeURIComponent(q)}`);
      expect(res.status, q).toBe(200);
      expect(res.json.items, q).toEqual([]);
    }
  });

  it('offers the starter tags when a young app has few tags, and leaves out a hidden one', async () => {
    const fresh = await createTestApp();
    try {
      const a = await signUp(fresh);
      expect((await a.call('GET', '/v1/tags/suggest?q=')).json.items.map((x: { name: string }) => x.name)).toEqual(['nif', 'aima', 'room', 'job', 'health', 'papers', 'language']);
      expect((await a.call('GET', '/v1/tags/suggest?q=%23ro')).json.items).toEqual([{ name: 'room', label: 'room', posts: 0 }]);
      const made = await fresh.deps.db.tags.ensure([{ name: 'nif', label: 'nif' }], new Date().toISOString());
      await fresh.deps.db.tags.setHidden(made.get('nif')!.id, true);
      expect((await a.call('GET', '/v1/tags/suggest?q=n')).json.items).toEqual([]); // "nif" is hidden, "aima" does not start with n
      // real tags come first, the starters after them
      await mk(a, { tags: ['room'] });
      await mk(a, { tags: ['roots'] });
      const mixed = (await a.call('GET', '/v1/tags/suggest?q=ro')).json.items as Array<{ name: string; posts: number }>;
      expect(mixed.map((x) => x.name).sort()).toEqual(['room', 'roots']);
    } finally {
      await fresh.close();
    }
  });
});

describe('trending', () => {
  it('counts different people, not posts: one person writing the same tag ten times is not trending', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const u = unique();
    for (let i = 0; i < 4; i++) await mk(a, { tags: [`solo${u}`] });
    await mk(a, { tags: [`duo${u}`] });
    await mk(b, { tags: [`duo${u}`] });
    await mk(b, { tags: [`duo${u}`] });
    const res = await a.call('GET', '/v1/tags/trending');
    expect(res.status).toBe(200);
    const mine = (res.json.items as Array<{ name: string; people: number; posts: number }>).filter((x) => x.name.endsWith(u));
    expect(mine).toEqual([{ name: `duo${u}`, label: `duo${u}`, people: 2, posts: 3 }]);
  });

  it('ignores friends-only posts, hidden tags and people who left', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const c = await signUp(t);
    const u = unique();
    await mk(a, { tags: [`priv${u}`], audience: 'friends' });
    await mk(b, { tags: [`priv${u}`], audience: 'friends' });
    await mk(a, { tags: [`gone${u}`] });
    await mk(b, { tags: [`gone${u}`] });
    expect((await c.call('GET', '/v1/tags/trending')).json.items.filter((x: { name: string }) => x.name.endsWith(u)).map((x: { name: string }) => x.name)).toEqual([`gone${u}`]);
    // one of the two people deletes their account: the tag is used by one active person only
    expect((await b.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await c.call('GET', '/v1/tags/trending')).json.items.filter((x: { name: string }) => x.name.endsWith(u))).toEqual([]);
  });

  it('only counts posts made since the date it is asked for (the list asks for 30 days back)', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const u = unique();
    await mk(a, { tags: [`when${u}`] });
    await new Promise((r) => setTimeout(r, 15));
    const middle = new Date().toISOString();
    await new Promise((r) => setTimeout(r, 15));
    await mk(b, { tags: [`when${u}`] });
    const since = async (iso: string) => (await t.deps.db.tags.trending(iso, 2, 50)).filter((x) => x.name === `when${u}`);
    expect(await since('2000-01-01T00:00:00.000Z')).toHaveLength(1); // both posts: 2 people
    expect(await since(middle)).toHaveLength(0); // only the second post: 1 person
  });
});

describe('the page of one tag', () => {
  it('says how many PUBLIC posts use it, and null when nobody has used it in public', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const u = unique();
    await mk(a, { tags: [`Page${u}`] });
    await mk(a, { tags: [`Page${u}`] });
    await mk(a, { tags: [`Page${u}`], audience: 'friends' });
    await mk(a, { tags: [`onlyfriends${u}`], audience: 'friends' });
    const page = (await b.call('GET', `/v1/tags/lookup?name=${encodeURIComponent('#PAGE' + u)}`)).json.tag;
    expect(page).toMatchObject({ name: `page${u}`, label: `Page${u}`, hidden: false, posts: 2 });
    expect((await b.call('GET', `/v1/tags/lookup?name=onlyfriends${u}`)).json).toEqual({ tag: null }); // its existence is not told
    expect((await b.call('GET', `/v1/tags/lookup?name=never${u}`)).json).toEqual({ tag: null });
    expect((await b.call('GET', `/v1/tags/lookup?name=${encodeURIComponent('two words')}`)).json).toEqual({ tag: null });
  });
});

describe('reporting a tag', () => {
  it('hides it after 3 different people report it, and then it is gone everywhere', async () => {
    const author = await signUp(t);
    const [r1, r2, r3] = (await Promise.all([signUp(t), signUp(t), signUp(t)])) as [Person, Person, Person];
    const u = unique();
    const post = await mk(author, { text: `look #bad${u} here`, tags: [`ok${u}`] });
    const tag = (await r1.call('GET', `/v1/tags/lookup?name=bad${u}`)).json.tag;
    const report = (p: Person) => p.call('POST', '/v1/reports', { targetType: 'tag', targetId: tag.id, reason: 'scam', alsoBlock: false });

    const first = await report(r1);
    expect(first.status).toBe(200);
    expect(first.json).toEqual({ ok: true, blocked: false, authorName: null }); // a tag has no author to name
    await report(r1); // the same person again does not count
    await report(r2);
    expect((await r3.call('GET', `/v1/tags/lookup?name=bad${u}`)).json.tag.hidden).toBe(false); // only 2 people so far
    await report(r3);

    expect((await r3.call('GET', `/v1/tags/lookup?name=bad${u}`)).json.tag).toMatchObject({ hidden: true, posts: 0 });
    expect(await feedIds(r3, `tag=bad${u}`)).toEqual([]); // the tag shows no posts
    expect(names((await r3.call('GET', `/v1/posts/${post.json.id}`)).json)).toEqual([`ok${u}`]); // the post stays, without that tag
    expect((await r3.call('GET', `/v1/tags/suggest?q=bad${u}`)).json.items).toEqual([]);
    const again = await mk(author, { tags: [`bad${u}`] });
    expect(again.status).toBe(422); // and nobody can use it any more
    expect(again.json.error.code).toBe('blocked_tag');
    expect((await report(await signUp(t))).status).toBe(404); // a hidden tag cannot be reported again
  });

  it('cannot report a tag that only private posts use, or one that does not exist', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const u = unique();
    await mk(a, { tags: [`private${u}`], audience: 'friends' });
    const tags = await t.deps.db.tags.byName(`private${u}`);
    expect(tags).toBeTruthy();
    expect((await b.call('POST', '/v1/reports', { targetType: 'tag', targetId: tags!.id, reason: 'scam', alsoBlock: false })).status).toBe(404);
    expect((await b.call('POST', '/v1/reports', { targetType: 'tag', targetId: crypto.randomUUID(), reason: 'scam', alsoBlock: false })).status).toBe(404);
  });
});
