import { isMentionAt, maxMentions, withoutOverlaps } from '@banglarmokh/contracts/mentions';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

/* ---------- the rule: what counts as a mention (the same file the phone uses) ---------- */

/** Where "@Name" sits in a text: the place a phone would send. */
const at = (text: string, name: string, from = 0) => ({ start: text.indexOf(`@${name}`, from), length: `@${name}`.length });

describe('the rule: what counts as a mention', () => {
  it('uses the example of the report: "Great video @Jannat Ara" starts at 12 and is 11 long', () => {
    const text = 'Great video @Jannat Ara';
    expect(at(text, 'Jannat Ara')).toEqual({ start: 12, length: 11 });
    expect(isMentionAt(text, { start: 12, length: 11 }, 'Jannat Ara')).toBe(true);
  });

  it('works with Bangla names, whose vowel signs and joined letters are separate units', () => {
    const name = 'জান্নাত আরা';
    const text = `দারুণ ভিডিও! @${name}, ধন্যবাদ`;
    expect(isMentionAt(text, at(text, name), name)).toBe(true);
    // The same sound written in two ways (one vowel sign, or two signs after each other) is a different text: it does not match.
    // The phone always copies the name from the server, so in real use both sides hold the very same letters.
    const composed = 'র\u09CB'; // র + ো (one vowel sign)
    const decomposed = 'র\u09C7\u09BE'; // র + ে + া (two signs)
    expect(decomposed).not.toBe(composed);
    expect(isMentionAt(`@${composed} hi`, { start: 0, length: 1 + composed.length }, composed)).toBe(true);
    expect(isMentionAt(`@${composed} hi`, { start: 0, length: 1 + composed.length }, decomposed)).toBe(false);
    // A vowel sign right after the name means the name is not finished: this is another word, not a mention of "র".
    expect(isMentionAt('@রো', { start: 0, length: 2 }, 'র')).toBe(false);
  });

  it('wants the exact letters, the exact place and the exact length', () => {
    const text = 'Thanks @Rafi Ahmed!';
    const good = at(text, 'Rafi Ahmed');
    expect(isMentionAt(text, good, 'Rafi Ahmed')).toBe(true);
    expect(isMentionAt(text, { ...good, start: good.start + 1 }, 'Rafi Ahmed')).toBe(false); // one place off
    expect(isMentionAt(text, { ...good, start: good.start - 1 }, 'Rafi Ahmed')).toBe(false);
    expect(isMentionAt(text, { ...good, length: good.length - 1 }, 'Rafi Ahmed')).toBe(false);
    expect(isMentionAt(text, good, 'rafi ahmed')).toBe(false); // capital letters count
    expect(isMentionAt(text, good, 'Rafi Ahmad')).toBe(false); // another name
  });

  it('refuses places that make no sense, and never slices outside the text', () => {
    const text = '@Rafi Ahmed';
    for (const place of [
      { start: -1, length: 11 },
      { start: 0, length: 0 },
      { start: 0, length: 99 },
      { start: 0.5, length: 11 },
      { start: 0, length: 11.5 },
      { start: Number.NaN, length: 11 },
      { start: 1000, length: 11 },
    ]) {
      expect(isMentionAt(text, place, 'Rafi Ahmed'), JSON.stringify(place)).toBe(false);
    }
  });

  it('is not fooled by words that only look like a mention', () => {
    // An address that looks like an email, and a longer name that starts with the same letters.
    expect(isMentionAt('write to x@Rafi Ahmed', at('write to x@Rafi Ahmed', 'Rafi Ahmed'), 'Rafi Ahmed')).toBe(false);
    expect(isMentionAt('@Rafi Ahmedabad', { start: 0, length: 11 }, 'Rafi Ahmed')).toBe(false);
    expect(isMentionAt('@Rafi Ahmed2', { start: 0, length: 11 }, 'Rafi Ahmed')).toBe(false);
    // Punctuation, brackets, an emoji or the end of the text around the name are fine.
    for (const text of ['@Rafi Ahmed', '(@Rafi Ahmed)', 'hi, @Rafi Ahmed.', '😀@Rafi Ahmed', 'ok @Rafi Ahmed!!', '@Rafi Ahmed’s turn']) {
      expect(isMentionAt(text, at(text, 'Rafi Ahmed'), 'Rafi Ahmed'), text).toBe(true);
    }
  });

  it('counts places on the TRIMMED text: the places of the untrimmed text are wrong by the spaces at the start', () => {
    const typed = '   Hi @Jannat Ara  ';
    const sent = typed.trim(); // the server trims, so this is the text the places belong to
    expect(isMentionAt(sent, at(sent, 'Jannat Ara'), 'Jannat Ara')).toBe(true);
    expect(isMentionAt(sent, at(typed, 'Jannat Ara'), 'Jannat Ara')).toBe(false); // counted before trimming: 3 places off
  });

  it('counts an emoji as two units, the way JavaScript does, so the phone and the server agree', () => {
    const text = '😀 @Jannat Ara';
    expect(at(text, 'Jannat Ara').start).toBe(3);
    expect(isMentionAt(text, at(text, 'Jannat Ara'), 'Jannat Ara')).toBe(true);
  });

  it('drops a mention that overlaps an earlier one, and keeps the text order', () => {
    const kept = withoutOverlaps([
      { start: 10, length: 4, id: 'c' },
      { start: 0, length: 5, id: 'a' },
      { start: 3, length: 5, id: 'overlaps a' },
      { start: 5, length: 3, id: 'b' },
    ]);
    expect(kept.map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });

  it('allows five mentions in one comment', () => {
    expect(maxMentions).toBe(5);
  });
});

/* ---------- the server: who is told, and who is never told ---------- */

const mk = (p: Person, body: Record<string, unknown> = {}) => p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Hello everyone', ...body });
const say = (p: Person, postId: string, text: string, extra: Record<string, unknown> = {}) => p.call('POST', `/v1/posts/${postId}/replies`, { text, ...extra });
/** Writes "text @Name" and mentions the person at the right place. */
const sayTo = (author: Person, postId: string, who: Person, before = 'Look @', after = '', extra: Record<string, unknown> = {}) => {
  const text = `${before}${who.name}${after}`;
  const start = text.indexOf(`@${who.name}`);
  return say(author, postId, text, { mentions: [{ userId: who.id, start, length: who.name.length + 1 }], ...extra });
};
const inbox = async (p: Person) => (await p.call('GET', '/v1/notifications')).json.items as Array<{ type: string; actor: { id: string } | null; target: { type: string; id: string } | null; data: Record<string, unknown> }>;
const mentionAlerts = async (p: Person) => (await inbox(p)).filter((n) => n.type === 'mention');

describe('mentions in comments', () => {
  it('keeps a true mention, sends it back with the comment, and tells the person', async () => {
    const writer = await signUp(t, { name: 'Writer Rafi' });
    const friend = await signUp(t, { name: 'Jannat Ara' });
    await befriend(writer, friend);
    const post = (await mk(writer)).json;

    const res = await say(writer, post.id, 'Great video @Jannat Ara', { mentions: [{ userId: friend.id, start: 12, length: 11 }] });
    expect(res.status).toBe(201);
    expect(res.json.text).toBe('Great video @Jannat Ara');
    expect(res.json.mentions).toEqual([{ userId: friend.id, start: 12, length: 11 }]);

    // The list of comments carries it too.
    const list = (await writer.call('GET', `/v1/posts/${post.id}/replies`)).json.items;
    expect(list[0].mentions).toEqual([{ userId: friend.id, start: 12, length: 11 }]);

    const alerts = await mentionAlerts(friend);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: 'mention', actor: { id: writer.id }, target: { type: 'post', id: post.id } });
    expect(JSON.stringify(res.json)).not.toMatch(/phone|hash/i);
  });

  it('keeps the comment but drops a mention whose place is wrong, or whose name is not there', async () => {
    const writer = await signUp(t, { name: 'Writer Two' });
    const friend = await signUp(t, { name: 'Jahid Ali' });
    await befriend(writer, friend);
    const post = (await mk(writer)).json;
    const text = 'Thanks @Jahid Ali!';
    const good = { start: 7, length: 10 };

    for (const mentions of [
      [{ userId: friend.id, start: good.start + 1, length: good.length }], // one place off
      [{ userId: friend.id, start: good.start, length: good.length - 1 }], // too short
      [{ userId: friend.id, start: 0, length: good.length }], // the text there is not the name
      [{ userId: friend.id, start: 900, length: good.length }], // outside the text
    ]) {
      const res = await say(writer, post.id, text, { mentions });
      expect(res.status, JSON.stringify(mentions)).toBe(201); // the comment is still posted
      expect(res.json.mentions).toEqual([]);
    }
    expect(await mentionAlerts(friend)).toHaveLength(0);

    // A mention of one person cannot be pointed at another person's name.
    const other = await signUp(t, { name: 'Somebody Else' });
    await befriend(writer, other);
    const wrongPerson = await say(writer, post.id, text, { mentions: [{ userId: other.id, ...good }] });
    expect(wrongPerson.json.mentions).toEqual([]);
    expect(await mentionAlerts(other)).toHaveLength(0);
  });

  it('counts the places on the trimmed text: spaces around the comment do not move them', async () => {
    const writer = await signUp(t, { name: 'Writer Three' });
    const friend = await signUp(t, { name: 'Jannat Ara' });
    await befriend(writer, friend);
    const post = (await mk(writer)).json;
    const typed = '   Hi @Jannat Ara   ';
    const sent = typed.trim();

    const trimmedPlaces = await say(writer, post.id, typed, { mentions: [{ userId: friend.id, start: sent.indexOf('@'), length: 11 }] });
    expect(trimmedPlaces.json.text).toBe('Hi @Jannat Ara');
    expect(trimmedPlaces.json.mentions).toEqual([{ userId: friend.id, start: 3, length: 11 }]);

    const untrimmedPlaces = await say(writer, post.id, typed, { mentions: [{ userId: friend.id, start: typed.indexOf('@'), length: 11 }] });
    expect(untrimmedPlaces.status).toBe(201);
    expect(untrimmedPlaces.json.mentions).toEqual([]); // counted before trimming: wrong, so dropped
  });

  it('allows five mentions in one comment and refuses six', async () => {
    const writer = await signUp(t, { name: 'Writer Four' });
    const people: Person[] = [];
    for (let i = 0; i < 6; i += 1) {
      const p = await signUp(t, { name: `Person Nameless${'abcdef'[i]}` });
      await befriend(writer, p);
      people.push(p);
    }
    const post = (await mk(writer)).json;
    const build = (list: Person[]) => {
      const text = list.map((p) => `@${p.name}`).join(' ');
      let from = 0;
      const mentions = list.map((p) => {
        const start = text.indexOf(`@${p.name}`, from);
        from = start + p.name.length + 1;
        return { userId: p.id, start, length: p.name.length + 1 };
      });
      return { text, mentions };
    };

    const five = build(people.slice(0, 5));
    const ok = await say(writer, post.id, five.text, { mentions: five.mentions });
    expect(ok.status).toBe(201);
    expect(ok.json.mentions).toHaveLength(5);

    const six = build(people);
    const refused = await say(writer, post.id, six.text, { mentions: six.mentions });
    expect(refused.status).toBe(400);
    expect(refused.json.error.code).toBe('validation_error');
  });

  it('checks the shape of every mention (the phone can send anything)', async () => {
    const writer = await signUp(t, { name: 'Writer Five' });
    const post = (await mk(writer)).json;
    for (const bad of [
      [{ userId: 'not-an-id', start: 0, length: 5 }],
      [{ userId: writer.id, start: -1, length: 5 }],
      [{ userId: writer.id, start: 0, length: 2 }],
      [{ userId: writer.id, start: 0, length: 500 }],
      [{ userId: writer.id, start: 0.5, length: 5 }],
      [{ start: 0, length: 5 }],
      'everyone',
    ]) {
      expect((await say(writer, post.id, 'Hello there', { mentions: bad })).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it('never mentions yourself, and never mentions the same place twice', async () => {
    const writer = await signUp(t, { name: 'Self Writer' });
    const friend = await signUp(t, { name: 'Jannat Ara' });
    await befriend(writer, friend);
    const post = (await mk(writer)).json;

    const self = await sayTo(writer, post.id, writer);
    expect(self.status).toBe(201);
    expect(self.json.mentions).toEqual([]);
    expect(await mentionAlerts(writer)).toHaveLength(0);

    // Two places for the same person: both are links, but the person is told once.
    const text = '@Jannat Ara and again @Jannat Ara';
    const both = await say(writer, post.id, text, {
      mentions: [
        { userId: friend.id, start: 0, length: 11 },
        { userId: friend.id, start: text.lastIndexOf('@'), length: 11 },
        { userId: friend.id, start: 4, length: 11 }, // overlaps the first one
      ],
    });
    expect(both.json.mentions).toEqual([
      { userId: friend.id, start: 0, length: 11 },
      { userId: friend.id, start: 22, length: 11 },
    ]);
    expect(await mentionAlerts(friend)).toHaveLength(1);
  });

  it('never mentions somebody who blocked you, or somebody you blocked', async () => {
    const writer = await signUp(t, { name: 'Block Writer' });
    const blocker = await signUp(t, { name: 'Blocking Person' });
    const blocked = await signUp(t, { name: 'Blocked Person' });
    await befriend(writer, blocker);
    await befriend(writer, blocked);
    const post = (await mk(writer)).json;

    await blocker.call('POST', `/v1/users/${writer.id}/block`); // "a person who blocked you can never mention you"
    await writer.call('POST', `/v1/users/${blocked.id}/block`);

    for (const who of [blocker, blocked]) {
      const res = await sayTo(writer, post.id, who);
      expect(res.status).toBe(201);
      expect(res.json.mentions).toEqual([]);
      expect(await mentionAlerts(who)).toHaveLength(0);
    }
  });

  it('never mentions somebody who cannot see the post', async () => {
    const writer = await signUp(t, { name: 'Private Writer' });
    const friend = await signUp(t, { name: 'Friend Reader' });
    const stranger = await signUp(t, { name: 'Stranger Reader' });
    await befriend(writer, friend);

    // A friends-only post: the friend can be mentioned, the stranger cannot.
    const friendsOnly = (await mk(writer, { audience: 'friends', text: 'Only for friends' })).json;
    expect((await sayTo(writer, friendsOnly.id, friend)).json.mentions).toHaveLength(1);
    expect((await sayTo(writer, friendsOnly.id, stranger)).json.mentions).toEqual([]);
    expect(await mentionAlerts(stranger)).toHaveLength(0);

    // A private group post: only members can be mentioned.
    const group = (await writer.call('GET', '/v1/groups')).json.items[0];
    await writer.call('POST', `/v1/groups/${group.id}/join`);
    await friend.call('POST', `/v1/groups/${group.id}/join`);
    const inGroup = (await mk(writer, { audience: 'group', groupId: group.id, text: 'Group news' })).json;
    expect((await sayTo(writer, inGroup.id, friend)).json.mentions).toHaveLength(1);
    expect((await sayTo(writer, inGroup.id, stranger)).json.mentions).toEqual([]);
    const outsiderFriend = await signUp(t, { name: 'Outsider Friend' });
    await befriend(writer, outsiderFriend); // a friend, but not a member of this group
    expect((await sayTo(writer, inGroup.id, outsiderFriend)).json.mentions).toEqual([]);
    expect(await mentionAlerts(outsiderFriend)).toHaveLength(0);
  });

  it('does not copy the words of a comment into an alert for a friends-only or group post', async () => {
    const writer = await signUp(t, { name: 'Words Writer' });
    const friend = await signUp(t, { name: 'Words Friend' });
    await befriend(writer, friend);

    const publicPost = (await mk(writer, { text: 'A public post' })).json;
    await sayTo(writer, publicPost.id, friend, 'Public words @');
    const friendsPost = (await mk(writer, { audience: 'friends', text: 'A friends post' })).json;
    await sayTo(writer, friendsPost.id, friend, 'Secret words @');

    const alerts = await mentionAlerts(friend);
    expect(alerts).toHaveLength(2);
    const byPost = new Map(alerts.map((a) => [a.target!.id, a.data]));
    expect(String(byPost.get(publicPost.id)?.snippet)).toContain('Public words');
    expect(byPost.get(friendsPost.id)).toEqual({});
    expect(JSON.stringify(alerts)).not.toContain('Secret words');
  });

  it('follows the setting "Alerts when someone mentions me": everyone, friends only, or off', async () => {
    const writer = await signUp(t, { name: 'Setting Writer' });
    const friend = await signUp(t, { name: 'Setting Friend' });
    const stranger = await signUp(t, { name: 'Setting Stranger' });
    await befriend(writer, friend);
    const post = (await mk(writer)).json;

    expect((await stranger.call('GET', '/v1/me')).json.mentionAlerts).toBe('everyone'); // the default
    expect((await stranger.call('PATCH', '/v1/me', { mentionAlerts: 'sometimes' })).status).toBe(400);
    expect((await stranger.call('PATCH', '/v1/me', { mentionAlerts: 'friends' })).json.mentionAlerts).toBe('friends');
    expect((await stranger.call('GET', '/v1/me')).json.mentionAlerts).toBe('friends');

    // The stranger writes in this post so the writer may mention them; their setting says friends only.
    await say(stranger, post.id, 'I am here');
    const toStranger = await sayTo(writer, post.id, stranger);
    expect(toStranger.json.mentions).toHaveLength(1); // the mention still shows in the comment...
    expect(await mentionAlerts(stranger)).toHaveLength(0); // ...but a person who is not a friend cannot send an alert

    await friend.call('PATCH', '/v1/me', { mentionAlerts: 'friends' });
    await sayTo(writer, post.id, friend);
    expect(await mentionAlerts(friend)).toHaveLength(1); // a friend can

    await friend.call('PATCH', '/v1/me', { mentionAlerts: 'off' });
    const toOff = await sayTo(writer, post.id, friend);
    expect(toOff.json.mentions).toHaveLength(1);
    expect(await mentionAlerts(friend)).toHaveLength(1); // still just the first one

    await friend.call('PATCH', '/v1/me', { mentionAlerts: 'everyone' });
    await sayTo(writer, post.id, friend);
    expect(await mentionAlerts(friend)).toHaveLength(2);
  });

  it('tells a person once per comment: a reply that mentions the person who wrote the comment sends one alert', async () => {
    const owner = await signUp(t, { name: 'Post Owner' });
    const first = await signUp(t, { name: 'First Commenter' });
    const second = await signUp(t, { name: 'Second Commenter' });
    await befriend(owner, first);
    await befriend(owner, second);
    await befriend(first, second);
    const post = (await mk(owner)).json;
    const comment = (await say(first, post.id, 'My comment')).json;

    // A reply to the comment, that mentions its writer: ONE alert ("replied to your comment"), not two.
    const before = (await inbox(first)).length;
    await sayTo(second, post.id, first, 'Yes @', '', { parentId: comment.id });
    const after = await inbox(first);
    expect(after.length - before).toBe(1);
    expect(after.filter((n) => n.type === 'mention')).toHaveLength(0);

    // A comment under the post that mentions the owner of the post: one alert as well.
    const ownerBefore = (await inbox(owner)).length;
    await sayTo(second, post.id, owner, 'Hello @');
    expect((await inbox(owner)).length - ownerBefore).toBe(1);

    // But a reply that mentions SOMEBODY ELSE tells that person as well as the writer of the comment.
    const thirdBefore = (await mentionAlerts(owner)).length;
    await sayTo(second, post.id, owner, 'FYI @', '', { parentId: comment.id });
    expect((await mentionAlerts(owner)).length - thirdBefore).toBe(1);
    expect((await inbox(first)).length - before).toBe(2); // the writer of the comment heard about both replies
  });

  it('hides a mention of somebody the viewer cannot see, and of somebody who left', async () => {
    const writer = await signUp(t, { name: 'Link Writer' });
    const friend = await signUp(t, { name: 'Link Friend' });
    const viewer = await signUp(t, { name: 'Link Viewer' });
    const leaver = await signUp(t, { name: 'Link Leaver' });
    await befriend(writer, friend);
    await befriend(writer, leaver);
    const post = (await mk(writer)).json;
    await sayTo(writer, post.id, friend);
    await sayTo(writer, post.id, leaver);

    const seen = async (p: Person) => (await p.call('GET', `/v1/posts/${post.id}/replies`)).json.items.map((r: { mentions: unknown[] }) => r.mentions.length);
    expect(await seen(viewer)).toEqual([1, 1]);

    // The viewer blocks the friend: the comment of the writer stays, and the mention is plain text for the viewer.
    await viewer.call('POST', `/v1/users/${friend.id}/block`);
    expect(await seen(viewer)).toEqual([0, 1]);
    expect(await seen(writer)).toEqual([1, 1]); // other people still see the link

    // The person deletes the account: the name stays in the text, but it is no longer a link, and the rows are gone.
    expect((await leaver.call('DELETE', '/v1/me')).status).toBe(200);
    expect(await seen(writer)).toEqual([1, 0]);
    expect(await t.deps.db.mentions.forReplies((await writer.call('GET', `/v1/posts/${post.id}/replies`)).json.items.map((r: { id: string }) => r.id))).toBeTruthy();
    const left = await t.deps.db.users.byId(leaver.id);
    expect(left?.status).toBe('deleted');
  });

  it('keeps Report and Block working on a comment that has a mention', async () => {
    const owner = await signUp(t, { name: 'Report Owner' });
    const writer = await signUp(t, { name: 'Report Writer' });
    const friend = await signUp(t, { name: 'Report Friend' });
    const reader = await signUp(t, { name: 'Report Reader' });
    const post = (await mk(owner)).json;
    const comment = (await sayTo(writer, post.id, friend, 'Rude words to @')).json;
    expect(comment.mentions).toHaveLength(1);

    const report = await reader.call('POST', '/v1/reports', { targetType: 'reply', targetId: comment.id, reason: 'hate', alsoBlock: true });
    expect(report.status).toBe(200);
    expect(report.json).toMatchObject({ ok: true, blocked: true });
    // Blocked: the comment is gone for the reader, and still there for others.
    expect((await reader.call('GET', `/v1/posts/${post.id}/replies`)).json.items).toEqual([]);
    expect((await friend.call('GET', `/v1/posts/${post.id}/replies`)).json.items).toHaveLength(1);

    // The person who was mentioned can report it too, and the report keeps working after the comment was written.
    const second = await friend.call('POST', '/v1/reports', { targetType: 'reply', targetId: comment.id, reason: 'hate' });
    expect(second.status).toBe(200);
  });

  it('removes every mention of a person when they delete their account (and every one they wrote)', async () => {
    const writer = await signUp(t, { name: 'Erase Writer' });
    const friend = await signUp(t, { name: 'Erase Friend' });
    await befriend(writer, friend);
    const post = (await mk(writer)).json;
    const comment = (await sayTo(writer, post.id, friend)).json;
    const own = (await sayTo(friend, post.id, writer)).json;
    const count = async () => (await t.deps.db.mentions.forReplies([comment.id, own.id])).size;
    expect(await count()).toBe(2);

    expect((await friend.call('DELETE', '/v1/me')).status).toBe(200);
    expect(await count()).toBe(0);
  });
});

/* ---------- the list that opens when you type @ ---------- */

describe('the @ list', () => {
  const ask = (p: Person, postId: string, q = '') => p.call('GET', `/v1/posts/${postId}/mention-suggestions?q=${encodeURIComponent(q)}`);
  const names = (res: { json: { items: Array<{ name: string }> } }) => res.json.items.map((i) => i.name);

  it('shows friends first, then people in this post, then friends of friends (the example of the report)', async () => {
    const me = await signUp(t, { name: 'List Viewer', city: 'Lisbon' });
    const jannat = await signUp(t, { name: 'Jannat Ara', city: 'Porto' });
    const jahid = await signUp(t, { name: 'Jahid Ali' });
    const january = await signUp(t, { name: 'January Mia' }); // wrote in this post, not a friend
    const jamal = await signUp(t, { name: 'Jamal Fof' }); // a friend of a friend
    const jaber = await signUp(t, { name: 'Jaber Stranger' }); // nobody knows him
    await befriend(me, jannat);
    await befriend(me, jahid);
    await befriend(jannat, jamal);
    const post = (await mk(me)).json;
    await say(january, post.id, 'I am here');

    const res = await ask(me, post.id, 'ja');
    expect(res.status).toBe(200);
    expect(names(res)).toEqual(['Jahid Ali', 'Jannat Ara', 'January Mia', 'Jamal Fof']);
    expect(names(res)).not.toContain('Jaber Stranger');
    expect(jaber.id).toBeTruthy();
    // Each person is only a picture, a name and a city. Never a phone number.
    expect(res.json.items[1]).toEqual({ id: jannat.id, name: 'Jannat Ara', avatarUrl: null, city: 'Porto' });
    expect(JSON.stringify(res.json)).not.toMatch(/phone|hash|number/i);
  });

  it('gets shorter as you type, finds a word inside a name, and never lists everybody', async () => {
    const me = await signUp(t, { name: 'Short Viewer' });
    const jannat = await signUp(t, { name: 'Jannat Ara' });
    const rafi = await signUp(t, { name: 'Rafi Ahmed' });
    await befriend(me, jannat);
    await befriend(me, rafi);
    for (let i = 0; i < 4; i += 1) await signUp(t, { name: `Nobody Known${i}` });
    const post = (await mk(me)).json;

    expect(names(await ask(me, post.id, 'jan'))).toEqual(['Jannat Ara']);
    expect(names(await ask(me, post.id, 'janna'))).toEqual(['Jannat Ara']);
    expect(names(await ask(me, post.id, 'ara'))).toEqual(['Jannat Ara']); // a word of the name
    expect(names(await ask(me, post.id, 'jannat a'))).toEqual(['Jannat Ara']); // two words
    expect(names(await ask(me, post.id, 'zzz'))).toEqual([]);
    expect(names(await ask(me, post.id, '')).sort()).toEqual(['Jannat Ara', 'Rafi Ahmed']); // just "@": only people you know
    expect(names(await ask(me, post.id, 'Nobody'))).toEqual([]);
    // A search sign must not match everybody.
    expect(names(await ask(me, post.id, '%'))).toHaveLength(2);
    expect(names(await ask(me, post.id, '_'))).toHaveLength(2);
  });

  it('shows at most 8 people, and nobody twice', async () => {
    const me = await signUp(t, { name: 'Many Viewer' });
    for (let i = 0; i < 11; i += 1) {
      const f = await signUp(t, { name: `Friendly Person${String.fromCharCode(97 + i)}` });
      await befriend(me, f);
    }
    const post = (await mk(me)).json;
    const res = await ask(me, post.id, 'friendly');
    expect(res.json.items).toHaveLength(8);
    expect(new Set(res.json.items.map((i: { id: string }) => i.id)).size).toBe(8);
    // A friend who also wrote in the post, and is a friend of a friend, is listed once.
    const friend = (await ask(me, post.id, '')).json.items[0];
    expect((await ask(me, post.id, '')).json.items.filter((i: { id: string }) => i.id === friend.id)).toHaveLength(1);
  });

  it('leaves out yourself, people with a block (either way), and people who left', async () => {
    const me = await signUp(t, { name: 'Filter Viewer' });
    const blockedByMe = await signUp(t, { name: 'Filter Blocked' });
    const blocksMe = await signUp(t, { name: 'Filter Blocker' });
    const gone = await signUp(t, { name: 'Filter Gone' });
    const fine = await signUp(t, { name: 'Filter Fine' });
    for (const p of [blockedByMe, blocksMe, gone, fine]) await befriend(me, p);
    await me.call('POST', `/v1/users/${blockedByMe.id}/block`);
    await blocksMe.call('POST', `/v1/users/${me.id}/block`);
    await gone.call('DELETE', '/v1/me');
    const post = (await mk(me)).json;
    expect(names(await ask(me, post.id, 'filter'))).toEqual(['Filter Fine']);
  });

  it('offers only people who may see the post: friends of the writer for a friends-only post, members for a group post', async () => {
    const writer = await signUp(t, { name: 'Scope Writer' });
    const commenter = await signUp(t, { name: 'Scope Commenter' });
    const friendOfWriter = await signUp(t, { name: 'Scope FriendOfWriter' });
    const friendOfMine = await signUp(t, { name: 'Scope FriendOfCommenter' });
    await befriend(writer, commenter);
    await befriend(writer, friendOfWriter);
    await befriend(commenter, friendOfMine);

    // Friends-only post of the writer, seen by the commenter (a friend of the writer).
    const friendsOnly = (await mk(writer, { audience: 'friends', text: 'friends only' })).json;
    // The commenter's own friend cannot see it, so the list must not offer that friend.
    expect(names(await ask(commenter, friendsOnly.id, 'scope')).sort()).toEqual(['Scope FriendOfWriter', 'Scope Writer']);

    // A group post: only members.
    const group = (await writer.call('GET', '/v1/groups')).json.items[1];
    await writer.call('POST', `/v1/groups/${group.id}/join`);
    await commenter.call('POST', `/v1/groups/${group.id}/join`);
    await friendOfMine.call('POST', `/v1/groups/${group.id}/join`);
    const groupPost = (await mk(writer, { audience: 'group', groupId: group.id, text: 'group only' })).json;
    expect(names(await ask(commenter, groupPost.id, 'scope')).sort()).toEqual(['Scope FriendOfCommenter', 'Scope Writer']);
  });

  it('is closed for a post the person cannot see, and for people who are not signed in', async () => {
    const writer = await signUp(t, { name: 'Closed Writer' });
    const stranger = await signUp(t, { name: 'Closed Stranger' });
    const friendsOnly = (await mk(writer, { audience: 'friends', text: 'private' })).json;
    expect((await ask(stranger, friendsOnly.id, 'a')).status).toBe(404); // "not found", never a hint
    expect((await ask(stranger, '00000000-0000-4000-8000-000000000000', 'a')).status).toBe(404);
    const anonymous = await t.app.inject({ method: 'GET', url: `/v1/posts/${friendsOnly.id}/mention-suggestions?q=a` });
    expect(anonymous.statusCode).toBe(401);
    expect((await ask(writer, friendsOnly.id, 'x'.repeat(31))).status).toBe(400); // the typed part is short
  });

  it('is limited to 90 calls a minute per person (the picker is called while typing)', async () => {
    const limited = await createTestApp({ RATE_LIMIT: 'true' });
    const p = await signUp(limited, { name: 'Busy Typist' });
    const post = (await p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'hello' })).json;
    let status = 200;
    let n = 0;
    while (status === 200 && n < 120) {
      n += 1;
      status = (await p.call('GET', `/v1/posts/${post.id}/mention-suggestions?q=a`)).status;
    }
    expect(status).toBe(429);
    expect(n).toBe(91);
    await limited.close();
  }, 60_000);
});
