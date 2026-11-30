import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const report = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/reports', { reason: 'scam', alsoBlock: false, ...body });
async function reporters(n: number) {
  return Promise.all(Array.from({ length: n }, () => signUp(t)));
}

describe('reporting', () => {
  it('accepts a report and tells who wrote it (for the "thank you" screen)', async () => {
    const author = await signUp(t, { name: 'Dodgy Dealer' });
    const me = await signUp(t);
    const post = (await author.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Pay 500 euros and I get you a job' })).json;
    const res = await report(me, { targetType: 'post', targetId: post.id, reason: 'fee', details: 'He asks for money first' });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true, blocked: false, authorName: 'Dodgy Dealer' });
  });

  it('checks the request', async () => {
    const me = await signUp(t);
    const id = crypto.randomUUID();
    expect((await report(me, { targetType: 'post', targetId: id, reason: 'bad-reason' })).status).toBe(400);
    expect((await report(me, { targetType: 'planet', targetId: id })).status).toBe(400);
    expect((await report(me, { targetType: 'post', targetId: 'abc' })).status).toBe(400);
    expect((await report(me, { targetType: 'post', targetId: id, details: 'x'.repeat(501) })).status).toBe(400);
    expect((await report(me, { targetType: 'post', targetId: id })).status).toBe(404); // no such post
  });

  it('cannot report your own content, or things you are not allowed to see', async () => {
    const author = await signUp(t);
    const stranger = await signUp(t);
    const own = (await author.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'mine' })).json;
    const secret = (await author.call('POST', '/v1/posts', { kind: 'post', audience: 'friends', text: 'friends only' })).json;
    expect((await report(author, { targetType: 'post', targetId: own.id })).json.error.code).toBe('self_report');
    expect((await report(author, { targetType: 'user', targetId: author.id })).status).toBe(422);
    expect((await report(stranger, { targetType: 'post', targetId: secret.id })).status).toBe(404);
  });

  it('hides a post only after 3 DIFFERENT people report it, and tells the author once', async () => {
    const author = await signUp(t);
    const [r1, r2, r3, r4] = await reporters(4) as [Person, Person, Person, Person];
    const viewer = await signUp(t);
    const post = (await author.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Easy money, send me a message' })).json;

    await report(r1, { targetType: 'post', targetId: post.id });
    await report(r1, { targetType: 'post', targetId: post.id }); // the same person again: does not count
    await report(r1, { targetType: 'post', targetId: post.id });
    await report(r2, { targetType: 'post', targetId: post.id });
    expect((await viewer.call('GET', `/v1/posts/${post.id}`)).status).toBe(200); // only 2 people so far

    await report(r3, { targetType: 'post', targetId: post.id });
    expect((await viewer.call('GET', `/v1/posts/${post.id}`)).status).toBe(404); // hidden
    expect((await viewer.call('GET', '/v1/feed')).json.items.map((p: { id: string }) => p.id)).not.toContain(post.id);
    expect((await author.call('GET', `/v1/users/${author.id}/posts`)).json.items).toEqual([]);

    expect((await report(r4, { targetType: 'post', targetId: post.id })).status).toBe(404); // nobody can open it now, so nobody can report it
    const notes = (await author.call('GET', '/v1/notifications')).json.items.filter((n: { type: string }) => n.type === 'moderation');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ target: { type: 'post', id: post.id }, data: { snippet: 'Easy money, send me a message' } });
  });

  it('hides a reply after 3 reports and fixes the answer count', async () => {
    const asker = await signUp(t);
    const scammer = await signUp(t);
    const q = (await asker.call('POST', '/v1/posts', { kind: 'help', topic: 'work', audience: 'public', text: 'Looking for work' })).json;
    const reply = (await scammer.call('POST', `/v1/posts/${q.id}/replies`, { text: 'Message me, I have a job for a small fee' })).json;
    await asker.call('POST', `/v1/posts/${q.id}/replies`, { text: 'I also wrote an answer' }); // a normal answer stays
    expect((await asker.call('GET', `/v1/posts/${q.id}`)).json.replyCount).toBe(2);
    for (const r of await reporters(3)) expect((await report(r, { targetType: 'reply', targetId: reply.id, reason: 'job' })).status).toBe(200);
    const after = (await asker.call('GET', `/v1/posts/${q.id}/replies`)).json.items;
    expect(after).toHaveLength(1);
    expect(after[0].text).toBe('I also wrote an answer');
    expect((await asker.call('GET', `/v1/posts/${q.id}`)).json.replyCount).toBe(1);
  });

  it('hides a story after 3 reports', async () => {
    const author = await signUp(t);
    const story = (await author.call('POST', '/v1/stories', { bgColor: 'coral', caption: 'Win a visa now', audience: 'public' })).json;
    const rs = await reporters(3);
    for (const r of rs) await report(r, { targetType: 'story', targetId: story.id });
    expect((await rs[0]!.call('GET', `/v1/stories/by/${author.id}`)).json.items).toEqual([]);
  });

  it('can block the author at the same time', async () => {
    const author = await signUp(t, { name: 'Pest Person' });
    const me = await signUp(t);
    await befriend(author, me);
    const post = (await author.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'spam spam' })).json;
    const res = await report(me, { targetType: 'post', targetId: post.id, reason: 'other', alsoBlock: true });
    expect(res.json).toMatchObject({ blocked: true, authorName: 'Pest Person' });
    expect((await me.call('GET', '/v1/me/blocks')).json.items.map((u: { id: string }) => u.id)).toEqual([author.id]);
    expect((await me.call('GET', '/v1/friends')).json.total).toBe(0);
    expect((await me.call('GET', `/v1/posts/${post.id}`)).status).toBe(404);
  });

  it('reports a person, a message and a chat (for a human to review)', async () => {
    const a = await signUp(t);
    const b = await signUp(t, { name: 'Rude Rafiq' });
    await befriend(a, b);
    const chat = (await a.call('POST', '/v1/chats/direct', { userId: b.id })).json;
    const msg = (await b.call('POST', `/v1/chats/${chat.id}/messages`, { type: 'text', text: 'send me money' })).json;
    expect((await report(a, { targetType: 'user', targetId: b.id, reason: 'hate' })).json.authorName).toBe('Rude Rafiq');
    expect((await report(a, { targetType: 'message', targetId: msg.id, reason: 'scam', alsoBlock: true })).json.blocked).toBe(true);
    const c = await signUp(t);
    expect((await report(c, { targetType: 'message', targetId: msg.id })).status).toBe(404); // an outsider cannot see the message
    expect((await report(c, { targetType: 'chat', targetId: chat.id })).status).toBe(404);
    const d = await signUp(t);
    expect((await report(d, { targetType: 'user', targetId: crypto.randomUUID() })).status).toBe(404);
  });

  it('a person who blocked you cannot be reported (they look like they do not exist)', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await b.call('POST', `/v1/users/${a.id}/block`);
    expect((await report(a, { targetType: 'user', targetId: b.id })).status).toBe(404);
  });
});

describe('fake accounts cannot hide real posts', () => {
  it('ignores reports from brand-new accounts when the account-age rule is on', async () => {
    const strict = await createTestApp({ REPORT_MIN_ACCOUNT_AGE_HOURS: '24' });
    const author = await signUp(strict);
    const viewer = await signUp(strict);
    const post = (await author.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'A real, honest post' })).json;
    for (const r of await Promise.all(Array.from({ length: 5 }, () => signUp(strict)))) await report(r, { targetType: 'post', targetId: post.id });
    expect((await viewer.call('GET', `/v1/posts/${post.id}`)).status).toBe(200); // 5 new accounts did nothing
    await strict.close();
  });
});
