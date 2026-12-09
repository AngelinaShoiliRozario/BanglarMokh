import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, hasFfmpeg, makeVideo, signUp, unique, upload, uploadImage, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const mk = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Hello', ...body });
const find = (p: Person, q: string, extra = '') => p.call('GET', `/v1/search/posts?q=${encodeURIComponent(q)}${extra}`);
const idsOf = (res: { json: { items: Array<{ id: string }> } }) => res.json.items.map((x) => x.id);

describe('searching posts', () => {
  it('finds words in the text, without caring for capital letters or accents', async () => {
    const a = await signUp(t);
    const u = unique();
    const post = await mk(a, { text: `Preciso de Ação urgente em Lisboa ${u}` });
    await mk(a, { text: `Another post about Porto ${u}` });
    for (const q of [`acao ${u}`, `AÇÃO ${u}`, `ação lisboa ${u}`, `lisboa`]) {
      expect(idsOf(await find(a, q)), q).toContain(post.json.id);
    }
    const two = await find(a, `acao porto ${u}`); // every word must be found
    expect(idsOf(two)).not.toContain(post.json.id);
    expect(two.json.items).toHaveLength(0);
    expect((await find(a, `acao ${u}`)).json.total).toBe(1);
  });

  it('finds a post by one of its tags even when the word is not in the text', async () => {
    const a = await signUp(t);
    const u = unique();
    const post = await mk(a, { text: 'Looking for something nice', tags: [`flat${u}`] });
    expect(idsOf(await find(a, `flat${u}`))).toEqual([post.json.id]);
    expect(idsOf(await find(a, `FLAT${u} nice`))).toEqual([post.json.id]);
  });

  it('"#tag" finds only posts with that tag and returns the page of the tag', async () => {
    const a = await signUp(t);
    const u = unique();
    const tagged = await mk(a, { text: 'in the centre', tags: [`Room${u}`] });
    const textOnly = await mk(a, { text: `my room${u} is nice` }); // the word, not the tag
    const res = await find(a, `#room${u}`);
    expect(idsOf(res)).toEqual([tagged.json.id]);
    expect(idsOf(res)).not.toContain(textOnly.json.id);
    expect(res.json.tag).toMatchObject({ name: `room${u}`, label: `Room${u}`, hidden: false, posts: 1 });
    // a tag and a word together
    expect(idsOf(await find(a, `#room${u} centre`))).toEqual([tagged.json.id]);
    expect(idsOf(await find(a, `#room${u} nothing`))).toEqual([]);
    // a plain word has no tag page
    expect((await find(a, `room${u}`)).json.tag).toBeNull();
  });

  it('finds Bangla tags and Bangla words', async () => {
    const a = await signUp(t);
    const kaj = String.fromCodePoint(0x0995, 0x09be, 0x099c); // কাজ
    const post = await mk(a, { text: `আমার ${kaj} দরকার`, tags: [kaj] });
    expect(idsOf(await find(a, `#${kaj}`))).toContain(post.json.id);
    expect(idsOf(await find(a, kaj))).toContain(post.json.id);
  });

  it('a search that cannot match anything finds nothing (never everything)', async () => {
    const a = await signUp(t);
    const u = unique();
    await mk(a, { text: `It costs 100 euros ${u}` });
    await mk(a, { text: `sale 100% off ${u}` });
    for (const q of ['%', '_', '\\', 'a', '% _', '#', '#a', '  ', '# #']) {
      const res = await find(a, q.trim() === '' ? 'x' : q);
      expect(res.status, q).toBe(200);
      if (q.trim() !== '') expect(res.json, q).toEqual({ items: [], nextCursor: null, total: 0, tag: null });
    }
    // "100%" means the letters 100%, not "100 and anything"
    const percent = await find(a, `100% ${u}`);
    expect(percent.json.items).toHaveLength(1);
    expect(percent.json.items[0].text).toContain('sale 100% off');
    // injection tries are only words
    for (const q of ["x' OR 1=1 --", `"; DROP TABLE posts; --`, "') UNION SELECT * FROM users --"]) {
      const res = await find(a, q);
      expect(res.status, q).toBe(200);
      expect(res.json.items, q).toEqual([]);
    }
    expect((await t.deps.db.users.byId(a.id))?.id).toBe(a.id); // the tables are still there
  });

  it('checks the request', async () => {
    const a = await signUp(t);
    expect((await a.call('GET', '/v1/search/posts')).status).toBe(400);
    expect((await a.call('GET', '/v1/search/posts?q=')).status).toBe(400);
    expect((await find(a, 'x'.repeat(61))).status).toBe(400);
    expect((await find(a, 'room', '&type=gifs')).status).toBe(400);
    expect((await find(a, 'room', '&when=yesterday')).status).toBe(400);
    expect((await find(a, 'room', '&sort=random')).status).toBe(400);
    expect((await find(a, 'room', '&limit=51')).status).toBe(400);
    expect((await find(a, 'room', '&cursor=abc')).status).toBe(400); // a made-up page link is refused in both orders
  });

  it('a made-up cursor in "helpful" order is refused, not guessed', async () => {
    const a = await signUp(t);
    expect((await find(a, 'room', '&sort=helpful&cursor=abc')).status).toBe(400);
    expect((await find(a, 'room', "&sort=helpful&cursor=1:'--")).status).toBe(400);
  });
});

describe('who a search may show (the same rule as the feed)', () => {
  it('never shows friends-only posts to strangers, but does to friends and the author', async () => {
    const author = await signUp(t);
    const friend = await signUp(t);
    const stranger = await signUp(t);
    await befriend(author, friend);
    const u = unique();
    const post = await mk(author, { text: `private ${u}`, audience: 'friends', tags: [`closed${u}`] });
    for (const q of [`private ${u}`, `#closed${u}`, `closed${u}`]) {
      expect(idsOf(await find(author, q)), q).toEqual([post.json.id]);
      expect(idsOf(await find(friend, q)), q).toEqual([post.json.id]);
      const none = await find(stranger, q);
      expect(none.json.items, q).toEqual([]);
      expect(none.json.total, q).toBe(0); // the number tells a stranger nothing either
      expect(none.json.tag, q).toBeNull();
    }
  });

  it('never shows group posts to people who are not in the group', async () => {
    const author = await signUp(t);
    const member = await signUp(t);
    const outsider = await signUp(t);
    const group = (await author.call('GET', '/v1/groups')).json.items[0];
    await author.call('POST', `/v1/groups/${group.id}/join`);
    await member.call('POST', `/v1/groups/${group.id}/join`);
    const u = unique();
    const post = await mk(author, { audience: 'group', groupId: group.id, text: `group secret ${u}`, tags: [`insider${u}`] });
    expect(idsOf(await find(member, `secret ${u}`))).toEqual([post.json.id]);
    expect((await find(outsider, `secret ${u}`)).json).toMatchObject({ items: [], total: 0 });
    expect((await find(outsider, `#insider${u}`)).json).toMatchObject({ items: [], total: 0, tag: null });
    // after leaving the group the door is closed again
    await member.call('DELETE', `/v1/groups/${group.id}/join`);
    expect((await find(member, `secret ${u}`)).json.items).toEqual([]);
  });

  it('does not show posts of people who blocked you or whom you blocked', async () => {
    const author = await signUp(t);
    const viewer = await signUp(t);
    const u = unique();
    await mk(author, { text: `blocked topic ${u}` });
    expect((await find(viewer, `blocked topic ${u}`)).json.total).toBe(1);
    await viewer.call('POST', `/v1/users/${author.id}/block`);
    expect((await find(viewer, `blocked topic ${u}`)).json).toMatchObject({ items: [], total: 0 });
    await viewer.call('DELETE', `/v1/users/${author.id}/block`);
    expect((await find(viewer, `blocked topic ${u}`)).json.total).toBe(1);
    await author.call('POST', `/v1/users/${viewer.id}/block`); // the other way round
    expect((await find(viewer, `blocked topic ${u}`)).json).toMatchObject({ items: [], total: 0 });
  });

  it('does not show deleted posts, posts hidden after reports, or posts of people who left', async () => {
    const author = await signUp(t);
    const leaver = await signUp(t);
    const viewer = await signUp(t);
    const reporters = await Promise.all([signUp(t), signUp(t), signUp(t)]);
    const u = unique();
    const deleted = await mk(author, { text: `will be deleted ${u}` });
    const reported = await mk(author, { text: `will be reported ${u}` });
    await mk(leaver, { text: `leaving soon ${u}` });
    expect((await find(viewer, u)).json.total).toBe(3);
    await author.call('DELETE', `/v1/posts/${deleted.json.id}`);
    for (const r of reporters) await r.call('POST', '/v1/reports', { targetType: 'post', targetId: reported.json.id, reason: 'scam', alsoBlock: false });
    await leaver.call('DELETE', '/v1/me');
    const res = await find(viewer, u);
    expect(res.json.items).toEqual([]);
    expect(res.json.total).toBe(0);
  });

  it('a hidden tag finds no posts, and says it is hidden', async () => {
    const author = await signUp(t);
    const viewer = await signUp(t);
    const u = unique();
    await mk(author, { text: `x ${u}`, tags: [`soon${u}`] });
    const tag = await t.deps.db.tags.byName(`soon${u}`);
    await t.deps.db.tags.setHidden(tag!.id, true);
    const res = await find(viewer, `#soon${u}`);
    expect(res.json.items).toEqual([]);
    expect(res.json.tag).toMatchObject({ hidden: true, posts: 0 });
    // the word also stops finding the post by tag (it may still find it by the words of its text)
    expect((await find(viewer, `soon${u}`)).json.items).toEqual([]);
  });

  it('a tag that a later change to TAG_BLOCKLIST blocks finds nothing, even on old posts', async () => {
    const author = await signUp(t);
    const u = unique();
    await mk(author, { text: 'old post', tags: [`later${u}`] });
    const strict = await createTestApp({ TAG_BLOCKLIST: `later${u}` });
    try {
      const viewer = await signUp(strict);
      expect((await find(viewer, `#later${u}`)).json).toMatchObject({ items: [], total: 0, tag: null });
    } finally {
      await strict.close();
    }
  });
});

describe('filters, order and pages of a post search', () => {
  it('filters by the city of the author', async () => {
    const lisbon = await signUp(t, { city: 'Lisbon' });
    const porto = await signUp(t, { city: 'Porto' });
    const u = unique();
    const a = await mk(lisbon, { text: `city test ${u}` });
    const b = await mk(porto, { text: `city test ${u}` });
    expect(idsOf(await find(lisbon, `city test ${u}`, '&city=Porto'))).toEqual([b.json.id]);
    expect(idsOf(await find(lisbon, `city test ${u}`, '&city=Lisbon'))).toEqual([a.json.id]);
    expect((await find(lisbon, `city test ${u}`)).json.total).toBe(2);
  });

  it('filters photos and videos', async () => {
    const a = await signUp(t);
    const u = unique();
    const plain = await mk(a, { text: `media ${u} plain` });
    const photo = await mk(a, { text: `media ${u} photo`, media: [{ type: 'image', url: await uploadImage(t, a) }] });
    expect(idsOf(await find(a, `media ${u}`, '&type=photos'))).toEqual([photo.json.id]);
    expect(new Set(idsOf(await find(a, `media ${u}`, '&type=all')))).toEqual(new Set([plain.json.id, photo.json.id]));
    expect((await find(a, `media ${u}`, '&type=videos')).json.items).toEqual([]);
    expect((await find(a, `media ${u}`, '&type=photos')).json.total).toBe(1);
  });

  it.skipIf(!hasFfmpeg)('finds posts with a video', async () => {
    const a = await signUp(t);
    const u = unique();
    const up = await upload(t, a, 'video', makeVideo(), { filename: 'v.mp4', mime: 'video/mp4' });
    expect(up.status).toBe(201);
    const withVideo = await mk(a, { text: `clip ${u}`, media: [{ type: 'video', url: up.json.url, durationSec: 1 }] });
    await mk(a, { text: `clip ${u} no video` });
    expect(idsOf(await find(a, `clip ${u}`, '&type=videos'))).toEqual([withVideo.json.id]);
  });

  it('"today", "this week" and "this month" include new posts and the date is a real filter', async () => {
    const a = await signUp(t);
    const u = unique();
    const post = await mk(a, { text: `fresh ${u}` });
    for (const when of ['today', 'week', 'month', 'any']) expect(idsOf(await find(a, `fresh ${u}`, `&when=${when}`)), when).toEqual([post.json.id]);
    const future = new Date(Date.now() + 60_000).toISOString();
    const none = await t.deps.db.posts.search(a.id, { words: [{ like: `fresh ${u}`, tag: null }], type: 'all', since: future, sort: 'newest' }, 10);
    expect(none).toEqual([]);
  });

  it('newest first, in pages, with the same total on every page', async () => {
    const a = await signUp(t);
    const u = unique();
    const made: string[] = [];
    for (let i = 0; i < 5; i++) made.push((await mk(a, { text: `paged ${u} number ${i}` })).json.id);
    const seen: string[] = [];
    let cursor = '';
    for (let page = 0; page < 3; page++) {
      const res = await find(a, `paged ${u}`, `&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.json.total).toBe(5);
      seen.push(...idsOf(res));
      if (!res.json.nextCursor) break;
      cursor = res.json.nextCursor;
    }
    expect(seen).toEqual([...made].reverse());
  });

  it('"helpful" puts the most liked first, and pages through ties without losing or repeating a post', async () => {
    const a = await signUp(t);
    const fans = await Promise.all([signUp(t), signUp(t), signUp(t)]);
    const u = unique();
    const p = [] as string[];
    for (let i = 0; i < 5; i++) p.push((await mk(a, { text: `helpful ${u} ${i}` })).json.id);
    // likes: p[3] has 3, p[1] has 2, p[0] and p[4] have 1, p[2] has 0
    for (const f of fans) await f.call('POST', `/v1/posts/${p[3]}/like`);
    for (const f of fans.slice(0, 2)) await f.call('POST', `/v1/posts/${p[1]}/like`);
    await fans[0]!.call('POST', `/v1/posts/${p[0]}/like`);
    await fans[1]!.call('POST', `/v1/posts/${p[4]}/like`);
    const all = await find(a, `helpful ${u}`, '&sort=helpful');
    expect(idsOf(all)).toEqual([p[3], p[1], p[4], p[0], p[2]]); // equal likes: the newer one first
    const seen: string[] = [];
    let cursor = '';
    for (let page = 0; page < 4; page++) {
      const res = await find(a, `helpful ${u}`, `&sort=helpful&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...idsOf(res));
      if (!res.json.nextCursor) break;
      expect(res.json.nextCursor).toMatch(/^\d+:[0-9a-f-]{36}$/);
      cursor = res.json.nextCursor;
    }
    expect(seen).toEqual([p[3], p[1], p[4], p[0], p[2]]);
  });

  it('stops counting at the limit it is given (a hard limit on the work)', async () => {
    const a = await signUp(t);
    const u = unique();
    for (let i = 0; i < 3; i++) await mk(a, { text: `cap ${u}` });
    const search = { words: [{ like: `cap ${u}`, tag: null }], type: 'all' as const, sort: 'newest' as const };
    expect(await t.deps.db.posts.searchCount(a.id, search, 2)).toBe(2); // 3 posts match, counting stops at 2
    expect(await t.deps.db.posts.searchCount(a.id, search, 10)).toBe(3);
    expect((await find(a, `cap ${u}`)).json.total).toBe(3);
  });
});

describe('searching people', () => {
  const people = (p: Person, q: string, extra = '') => p.call('GET', `/v1/search/people?q=${encodeURIComponent(q)}${extra}`);

  it('finds a person by first name, last name and part of a name, without caring for capitals or accents', async () => {
    const me = await signUp(t);
    const u = unique();
    const jose = await signUp(t, { name: `José Almeida${u}`, city: 'Porto' });
    const rafi = await signUp(t, { name: `Rafi Ahmed${u}`, city: 'Lisbon' });
    expect((await people(me, `jose`)).json.items.map((x: { id: string }) => x.id)).toContain(jose.id);
    expect((await people(me, `JOSÉ almeida${u}`)).json.items.map((x: { id: string }) => x.id)).toEqual([jose.id]);
    expect((await people(me, `ahmed${u}`)).json.items.map((x: { id: string }) => x.id)).toEqual([rafi.id]); // the second word of the name
    expect((await people(me, `raf`)).json.items.map((x: { id: string }) => x.id)).toContain(rafi.id); // the start of a word
    expect((await people(me, `afi ahmed${u}`)).json.items).toEqual([]); // not the middle of a word
    expect((await people(me, `ahmed${u}`, '&city=Porto')).json.items).toEqual([]);
    expect((await people(me, `ahmed${u}`, '&city=Lisbon')).json.total).toBe(1);
  });

  it('shows only name, picture and city, never myself, people who blocked me, people I blocked, or people who left', async () => {
    const me = await signUp(t, { name: `Searcher Same${unique()}` });
    const myName = (await me.call('GET', '/v1/me')).json.name as string;
    const u = unique();
    const visible = await signUp(t, { name: `Visible Same${u}` });
    const blockedByMe = await signUp(t, { name: `Blocked Same${u}` });
    const blocksMe = await signUp(t, { name: `Blocker Same${u}` });
    const gone = await signUp(t, { name: `Gone Same${u}` });
    await me.call('POST', `/v1/users/${blockedByMe.id}/block`);
    await blocksMe.call('POST', `/v1/users/${me.id}/block`);
    await gone.call('DELETE', '/v1/me');
    const res = await people(me, `same${u}`); // the second word of all five names
    expect(res.json.items).toEqual([{ id: visible.id, name: `Visible Same${u}`, avatarUrl: null, city: 'Lisbon' }]);
    expect(res.json.total).toBe(1);
    expect(JSON.stringify(res.json)).not.toMatch(/phone|hash|status|lastSeen/i);
    expect((await people(me, `blocked same${u}`)).json.items).toEqual([]);
    expect((await people(me, `blocker same${u}`)).json.items).toEqual([]);
    expect((await people(me, `gone same${u}`)).json.items).toEqual([]);
    expect((await people(me, myName)).json.items.map((x: { id: string }) => x.id)).not.toContain(me.id); // never myself
  });

  it('finds a person by their Bangla name', async () => {
    const me = await signUp(t);
    const who = await signUp(t, { name: `Banglaname${unique()}` });
    const bn = String.fromCodePoint(0x09b0, 0x09be, 0x09ab, 0x09bf); // রাফি
    expect((await who.call('PATCH', '/v1/me', { nameBn: bn })).status).toBe(200);
    expect((await people(me, bn)).json.items.map((x: { id: string }) => x.id)).toEqual([who.id]);
  });

  it('a search of only signs finds nobody', async () => {
    const me = await signUp(t);
    for (const q of ['%', '__', '%%', 'a', '\\']) expect((await people(me, q)).json, q).toEqual({ items: [], total: 0 });
  });
});

describe('searching groups', () => {
  const groups = (p: Person, q: string) => p.call('GET', `/v1/search/groups?q=${encodeURIComponent(q)}`);

  it('finds groups by name or by what they are about, with a total', async () => {
    const me = await signUp(t);
    const res = await groups(me, 'PORTO');
    expect(res.status).toBe(200);
    expect(res.json.items.map((g: { slug: string }) => g.slug)).toContain('porto');
    expect(res.json.total).toBe(res.json.items.length);
    expect(res.json.items[0]).toHaveProperty('joined');
    expect((await groups(me, 'zzzz' + unique())).json).toEqual({ items: [], total: 0 });
    expect((await groups(me, '%')).json).toEqual({ items: [], total: 0 });
  });
});

/* ---------- jobs and services ---------- */

const company = (p: Person, body: Record<string, unknown> = {}) => p.call('POST', '/v1/companies', { name: 'Search Test Lda', city: 'Alentejo', about: 'Farm', ...body });
const jobBody = (body: Record<string, unknown> = {}) => ({
  title: 'Fruit picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '€1,000 / month',
  accommodation: 'shared', perks: ['Meals'], language: 'Basic Portuguese', ...body,
});
async function employerWith(jobs: Array<Record<string, unknown>>, companyName = `Farm ${unique()} Lda`) {
  const owner = await signUp(t);
  expect((await company(owner, { name: companyName })).status).toBe(201);
  const made = [];
  for (const j of jobs) {
    const res = await owner.call('POST', '/v1/jobs', jobBody(j));
    expect(res.status).toBe(201);
    made.push(res.json);
  }
  return { owner, made };
}

describe('searching jobs', () => {
  const jobs = (p: Person, q: string, extra = '') => p.call('GET', `/v1/search/jobs?q=${encodeURIComponent(q)}${extra}`);

  it('finds jobs by words in the title, the company name, the city or the place, and filters them', async () => {
    const u = unique();
    const me = await signUp(t);
    const { made } = await employerWith(
      [
        { title: `Cook ${u}`, city: 'Lisbon', location: 'Alfama', category: 'restaurant', salary: '€1,150 / month', accommodation: 'none' },
        { title: `Cleaner ${u}`, city: 'Porto', location: 'Boavista', category: 'construction', salary: '€900 / month', accommodation: 'provided' },
        { title: `Driver ${u}`, city: 'Porto', location: 'Gaia', category: 'delivery', salary: '€8 / hour', accommodation: 'shared' },
      ],
      `Sunrise${u} Lda`,
    );
    const [cook, cleaner, driver] = made;
    const ids = (r: { json: { items: Array<{ id: string }> } }) => r.json.items.map((x) => x.id).sort();
    expect(ids(await jobs(me, `sunrise${u}`))).toEqual([cook.id, cleaner.id, driver.id].sort()); // the company name
    expect(ids(await jobs(me, `cook ${u}`))).toEqual([cook.id]);
    expect(ids(await jobs(me, `alfama ${u}`))).toEqual([cook.id]); // the place
    expect(ids(await jobs(me, `porto ${u}`))).toEqual([cleaner.id, driver.id].sort()); // the city
    expect(ids(await jobs(me, `sunrise${u}`, '&city=Porto'))).toEqual([cleaner.id, driver.id].sort());
    expect(ids(await jobs(me, `sunrise${u}`, '&category=construction'))).toEqual([cleaner.id]);
    expect(ids(await jobs(me, `sunrise${u}`, '&housing=true'))).toEqual([cleaner.id, driver.id].sort()); // provided or shared
    // Pay per month: only jobs that clearly say a monthly pay; an hourly rate is not guessed into a month
    expect(ids(await jobs(me, `sunrise${u}`, '&payMin=1000'))).toEqual([cook.id]);
    expect(ids(await jobs(me, `sunrise${u}`, '&payMin=900'))).toEqual([cook.id, cleaner.id].sort());
    expect(ids(await jobs(me, `sunrise${u}`, '&payMin=1200'))).toEqual([]);
    // all together, and the total follows the same filters
    const all = await jobs(me, `sunrise${u}`, '&city=Porto&housing=true&payMin=800');
    expect(ids(all)).toEqual([cleaner.id]);
    expect(all.json.total).toBe(1);
    expect((await jobs(me, `sunrise${u}`)).json.total).toBe(3);
  });

  it('shows only open jobs of people you may see', async () => {
    const u = unique();
    const me = await signUp(t);
    const { owner, made } = await employerWith([{ title: `Open ${u}` }, { title: `Closing ${u}` }], `Visible${u} Lda`);
    expect((await owner.call('PATCH', `/v1/jobs/${made[1].id}`, { status: 'closed' })).status).toBe(200);
    expect((await jobs(me, `visible${u}`)).json.items.map((x: { id: string }) => x.id)).toEqual([made[0].id]);
    await me.call('POST', `/v1/users/${owner.id}/block`);
    expect((await jobs(me, `visible${u}`)).json).toEqual({ items: [], nextCursor: null, total: 0 });
  });

  it('pages, and signs only find nothing', async () => {
    const u = unique();
    const me = await signUp(t);
    await employerWith([{ title: `Page one ${u}` }, { title: `Page two ${u}` }, { title: `Page three ${u}` }], `Pager${u} Lda`);
    const first = await jobs(me, `pager${u}`, '&limit=2');
    expect(first.json.items).toHaveLength(2);
    expect(first.json.total).toBe(3);
    const second = await jobs(me, `pager${u}`, `&limit=2&cursor=${first.json.nextCursor}`);
    expect(second.json.items).toHaveLength(1);
    expect(second.json.nextCursor).toBeNull();
    for (const q of ['%', '_', 'a']) expect((await jobs(me, q)).json, q).toEqual({ items: [], nextCursor: null, total: 0 });
    expect((await jobs(me, 'x', '&payMin=-1')).status).toBe(400);
    expect((await jobs(me, 'xx', '&housing=false')).status).toBe(400);
    expect((await jobs(me, 'xx', '&category=nonsense')).status).toBe(400);
  });

  it('the old Jobs list uses the same words and still hides a search made only of signs', async () => {
    const u = unique();
    const me = await signUp(t);
    const { made } = await employerWith([{ title: `Welder ${u}` }], `Weld${u} Lda`);
    const list = await me.call('GET', `/v1/jobs?q=${encodeURIComponent(`WELDER ${u}`)}`);
    expect(list.json.items.map((x: { id: string }) => x.id)).toEqual([made[0].id]);
    expect((await me.call('GET', '/v1/jobs?q=%25')).json.items).toEqual([]);
    expect((await me.call('GET', '/v1/jobs?q=_')).json.items).toEqual([]);
  });
});

describe('searching services', () => {
  const services = (p: Person, q: string, extra = '') => p.call('GET', `/v1/search/services?q=${encodeURIComponent(q)}${extra}`);
  const offer = async (name: string, body: Record<string, unknown>, city = 'Lisbon') => {
    const p = await signUp(t, { name, city });
    const res = await p.call('POST', '/v1/services', { title: 'Electrician', category: 'electrician', rate: '€20 / hour', area: 'Lisbon', bio: 'Wiring', ...body });
    expect(res.status).toBe(201);
    return { p, service: res.json };
  };

  it('finds services by title, provider name and area, and filters by category and city', async () => {
    const u = unique();
    const me = await signUp(t);
    const a = await offer(`Sparky${u} Santos`, { title: `Wiring ${u}`, area: 'Cascais' }, 'Lisbon');
    const b = await offer(`Plumby${u} Silva`, { title: `Pipes ${u}`, category: 'plumber', area: 'Matosinhos' }, 'Porto');
    const ids = (r: { json: { items: Array<{ id: string }> } }) => r.json.items.map((x) => x.id);
    expect(ids(await services(me, `wiring ${u}`))).toEqual([a.service.id]);
    expect(ids(await services(me, `sparky${u}`))).toEqual([a.service.id]); // the provider's name
    expect(ids(await services(me, `matosinhos`))).toContain(b.service.id); // the area
    expect(ids(await services(me, `${u}`)).sort()).toEqual([a.service.id, b.service.id].sort()); // both titles hold the word
    expect(ids(await services(me, `pipes ${u}`, '&category=plumber'))).toEqual([b.service.id]);
    expect(ids(await services(me, `pipes ${u}`, '&category=electrician'))).toEqual([]);
    expect(ids(await services(me, `pipes ${u}`, '&city=Porto'))).toEqual([b.service.id]);
    expect(ids(await services(me, `pipes ${u}`, '&city=Lisbon'))).toEqual([]);
    expect((await services(me, `wiring ${u}`)).json.total).toBe(1);
  });

  it('hides paused services and services of blocked people', async () => {
    const u = unique();
    const me = await signUp(t);
    const a = await offer(`Pausey${u}`, { title: `Paint ${u}` });
    const b = await offer(`Blocky${u}`, { title: `Paint ${u} two` });
    expect((await services(me, `paint ${u}`)).json.total).toBe(2);
    expect((await a.p.call('PATCH', `/v1/services/${a.service.id}`, { status: 'paused' })).status).toBe(200);
    expect((await services(me, `paint ${u}`)).json.items.map((x: { id: string }) => x.id)).toEqual([b.service.id]);
    await me.call('POST', `/v1/users/${b.p.id}/block`);
    expect((await services(me, `paint ${u}`)).json).toEqual({ items: [], nextCursor: null, total: 0 });
  });
});

describe('the top answer', () => {
  it('gives a few of each kind in one answer', async () => {
    const u = unique();
    const me = await signUp(t);
    const other = await signUp(t, { name: `Topper${u} Rahman` });
    await mk(other, { text: `topper${u} is looking for work`, tags: [`topper${u}`] });
    await employerWith([{ title: `Topper${u} cook` }], `Topper${u} Kitchens`);
    await offer2(`Topper${u} wiring`);
    const res = await me.call('GET', `/v1/search/top?q=${encodeURIComponent(`topper${u}`)}`);
    expect(res.status).toBe(200);
    expect(res.json.tag).toBeNull();
    expect(res.json.posts).toHaveLength(1);
    expect(res.json.people.map((x: { id: string }) => x.id)).toEqual([other.id]);
    expect(res.json.jobs).toHaveLength(1);
    expect(res.json.services).toHaveLength(1);
    expect(res.json.groups).toEqual([]);
  });

  it('a tag search shows only that tag and its posts', async () => {
    const u = unique();
    const me = await signUp(t);
    const other = await signUp(t, { name: `Tagger${u} Person` });
    const post = await mk(other, { text: 'hello', tags: [`tagged${u}`] });
    const res = await me.call('GET', `/v1/search/top?q=${encodeURIComponent(`#tagged${u}`)}`);
    expect(res.json.tag).toMatchObject({ name: `tagged${u}`, posts: 1 });
    expect(res.json.posts.map((x: { id: string }) => x.id)).toEqual([post.json.id]);
    expect(res.json.people).toEqual([]);
    expect(res.json.jobs).toEqual([]);
  });

  it('is empty (not "everything") for a search that cannot match', async () => {
    const me = await signUp(t);
    expect((await me.call('GET', '/v1/search/top?q=%25')).json).toEqual({ tag: null, posts: [], people: [], groups: [], jobs: [], services: [] });
  });
});

async function offer2(title: string) {
  const p = await signUp(t);
  const res = await p.call('POST', '/v1/services', { title, category: 'electrician', rate: '€20 / hour', area: 'Lisbon', bio: 'Wiring' });
  expect(res.status).toBe(201);
  return res.json;
}

describe('every search route needs a login', () => {
  it('answers 401 without a token', async () => {
    const anon = (url: string) => t.app.inject({ method: 'GET', url });
    for (const url of ['/v1/search/top?q=room', '/v1/search/posts?q=room', '/v1/search/people?q=room', '/v1/search/groups?q=room', '/v1/search/jobs?q=room', '/v1/search/services?q=room', '/v1/tags/suggest?q=ro', '/v1/tags/trending', '/v1/tags/lookup?name=room']) {
      expect((await anon(url)).statusCode, url).toBe(401);
    }
  });

  it('the answers say "do not keep this" (a search is personal)', async () => {
    const me = await signUp(t);
    const res = await me.call('GET', '/v1/search/top?q=room');
    expect(String(res.headers['cache-control'])).toContain('no-store');
  });
});
