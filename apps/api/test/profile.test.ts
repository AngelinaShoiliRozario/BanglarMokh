import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, signUp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('profile setup', () => {
  it('is "onboarded" only after name and city are set', async () => {
    const p = await signUp(t, { name: null as never });
    expect((await p.call('GET', '/v1/me')).json.onboarded).toBe(false);
    const res = await p.call('PATCH', '/v1/me', { name: 'Rafi Ahmed', city: 'Lisbon', district: 'Sylhet', bio: 'Hello', uiLang: 'bn' });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ name: 'Rafi Ahmed', city: 'Lisbon', district: 'Sylhet', uiLang: 'bn', onboarded: true });
  });

  it('checks every field', async () => {
    const p = await signUp(t);
    const bad = async (body: unknown) => (await p.call('PATCH', '/v1/me', body)).status;
    expect(await bad({ name: 'A' })).toBe(400);
    expect(await bad({ name: 'x'.repeat(61) })).toBe(400);
    expect(await bad({ city: 'Mars' })).toBe(400);
    expect(await bad({ bio: 'x'.repeat(301) })).toBe(400);
    expect(await bad({ avatarUrl: 'https://evil.example/pic.png' })).toBe(400); // only our own files
    expect(await bad({ avatarUrl: '/uploads/../../etc/passwd' })).toBe(400);
    const res = await p.call('PATCH', '/v1/me', { name: 'A' });
    expect(res.json.error.code).toBe('validation_error');
    expect(res.json.error.details[0].path).toBe('name');
  });

  it('does not allow names that look like staff (scam protection)', async () => {
    const p = await signUp(t);
    for (const name of ['Banglarmokh Support', 'Official Admin', 'Verified Helper']) {
      const res = await p.call('PATCH', '/v1/me', { name });
      expect(res.status, name).toBe(422);
      expect(res.json.error.code).toBe('reserved_name');
    }
  });

  it('does not allow a picture that you did not upload yourself', async () => {
    const p = await signUp(t);
    const res = await p.call('PATCH', '/v1/me', { avatarUrl: `/uploads/${'a'.repeat(32)}.webp` });
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe('bad_media');
  });
});

describe('who can see what', () => {
  it('strangers see only name, photo and city. Friends see more.', async () => {
    const a = await signUp(t, { name: 'Anika Rahman', city: 'Porto', district: 'Dhaka' });
    await a.call('PATCH', '/v1/me', { bio: 'I help with papers', speaks: 'Bangla, Portuguese', area: 'Campo Pequeno' });
    const stranger = await signUp(t);
    const friend = await signUp(t);
    await befriend(a, friend);

    const s = (await stranger.call('GET', `/v1/users/${a.id}`)).json;
    expect(s).toMatchObject({ name: 'Anika Rahman', city: 'Porto', relation: 'none', bio: '', district: null, area: null, speaks: null, friendCount: 0 });
    const f = (await friend.call('GET', `/v1/users/${a.id}`)).json;
    expect(f).toMatchObject({ relation: 'friends', bio: 'I help with papers', district: 'Dhaka', area: 'Campo Pequeno', friendCount: 1 });
    const me = (await a.call('GET', `/v1/users/${a.id}`)).json;
    expect(me.relation).toBe('self');

    // nothing secret ever leaves the server: no FIELD with a phone, a hash, a status or a last-seen time
    // (the word "phone" may appear as the NAME of a trust tick, "level":"phone", so only the field names are checked)
    for (const body of [s, f, me]) expect(Object.keys(body).filter((k) => /phone|hash|status|deletedAt|lastSeen/i.test(k))).toEqual([]);
  });

  it('shows a pending friend request on the profile', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const sent = await a.call('POST', '/v1/friends/requests', { userId: b.id });
    expect((await a.call('GET', `/v1/users/${b.id}`)).json).toMatchObject({ relation: 'request_sent', requestId: sent.json.requestId });
    expect((await b.call('GET', `/v1/users/${a.id}`)).json).toMatchObject({ relation: 'request_received', requestId: sent.json.requestId });
  });

  it('blocking hides both people from each other and ends the friendship', async () => {
    const a = await signUp(t, { name: 'Blocker Bee' });
    const b = await signUp(t, { name: 'Blocked Bob' });
    await befriend(a, b);
    expect((await a.call('POST', `/v1/users/${b.id}/block`)).status).toBe(200);

    expect((await b.call('GET', `/v1/users/${a.id}`)).status).toBe(404); // looks like "no such person"
    const mine = await a.call('GET', `/v1/users/${b.id}`); // the blocker can still open it, to unblock
    expect(mine.status).toBe(200);
    expect(mine.json.blockedByViewer).toBe(true);
    expect(mine.json.relation).toBe('none');

    expect((await b.call('GET', '/v1/users/search?q=Blocker')).json.items).toHaveLength(0);
    expect((await a.call('GET', '/v1/users/search?q=Blocked')).json.items).toHaveLength(0);
    expect((await a.call('GET', '/v1/me/blocks')).json.items.map((u: { id: string }) => u.id)).toEqual([b.id]);
    expect((await b.call('POST', '/v1/friends/requests', { userId: a.id })).status).toBe(404);

    await a.call('DELETE', `/v1/users/${b.id}/block`);
    expect((await b.call('GET', `/v1/users/${a.id}`)).status).toBe(200);
    expect((await a.call('POST', `/v1/users/${a.id}/block`)).status).toBe(403); // not yourself
  });

  it('finds people by the start of a name, ignoring capitals', async () => {
    const x = await signUp(t, { name: 'Zubayer Hossain' });
    const seeker = await signUp(t);
    const found = (await seeker.call('GET', '/v1/users/search?q=zubay')).json.items;
    expect(found.map((u: { id: string }) => u.id)).toContain(x.id);
    expect(Object.keys(found[0]).sort()).toEqual(['avatarUrl', 'city', 'id', 'name']);
    expect((await seeker.call('GET', '/v1/users/search?q=%25%25')).json.items).toEqual([]); // % is not a wildcard
    expect((await seeker.call('GET', '/v1/users/search?q=__')).json.items).toEqual([]); // neither is _
    expect((await seeker.call('GET', '/v1/users/search?q=z')).status).toBe(400); // one letter would list everybody
    expect((await seeker.call('GET', '/v1/users/search?q=')).status).toBe(400);
  });

  it('deleting my account erases my profile and my posts for everybody', async () => {
    const a = await signUp(t, { name: 'Leaving Lina' });
    const friend = await signUp(t);
    await befriend(a, friend);
    const post = await a.call('POST', '/v1/posts', { kind: 'post', text: 'Goodbye everyone', audience: 'public' });
    expect(post.status).toBe(201);
    expect((await friend.call('GET', '/v1/feed')).json.items.map((p: { id: string }) => p.id)).toContain(post.json.id);

    expect((await a.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await friend.call('GET', `/v1/users/${a.id}`)).status).toBe(404);
    expect((await friend.call('GET', '/v1/feed')).json.items.map((p: { id: string }) => p.id)).not.toContain(post.json.id);
    expect((await friend.call('GET', `/v1/posts/${post.json.id}`)).status).toBe(404);
    expect((await friend.call('GET', '/v1/users/search?q=Leaving')).json.items).toHaveLength(0);
    expect((await friend.call('GET', '/v1/friends')).json.total).toBe(0);
  });
});

describe('counters', () => {
  it('counts unread notifications, chats and friend requests', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    expect((await b.call('GET', '/v1/me/counters')).json).toEqual({ notifications: 0, chats: 0, friendRequests: 0, jobs: 0, services: 0 });
    await a.call('POST', '/v1/friends/requests', { userId: b.id });
    const c = (await b.call('GET', '/v1/me/counters')).json;
    expect(c.friendRequests).toBe(1);
    expect(c.notifications).toBe(1);
    await b.call('POST', '/v1/notifications/read-all');
    expect((await b.call('GET', '/v1/me/counters')).json.notifications).toBe(0);
  });
});
