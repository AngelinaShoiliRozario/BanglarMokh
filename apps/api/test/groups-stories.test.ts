import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/plugins/auth.js';
import { befriend, caller, createTestApp, signUp, uploadImage, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('community groups', () => {
  it('lists the 8 community groups, with filters and search', async () => {
    const p = await signUp(t);
    const all = (await p.call('GET', '/v1/groups')).json.items;
    expect(all).toHaveLength(8);
    expect(all.every((g: { joined: boolean; memberCount: number }) => g.joined === false && g.memberCount === 0)).toBe(true);
    const cities = (await p.call('GET', '/v1/groups?filter=city')).json.items;
    const topics = (await p.call('GET', '/v1/groups?filter=topic')).json.items;
    expect(cities.length + topics.length).toBe(8);
    expect(cities.every((g: { kind: string }) => g.kind !== 'topic')).toBe(true);
    expect((await p.call('GET', '/v1/groups?q=porto')).json.items.map((g: { slug: string }) => g.slug)).toEqual(['porto']);
    expect((await p.call('GET', '/v1/groups?q=%25')).json.items).toEqual([]); // % is just a letter, not "everything"
    expect((await p.call('GET', '/v1/groups?filter=mine')).json.items).toEqual([]);
  });

  it('joining and leaving is safe to repeat and keeps the member count exact', async () => {
    const [a, b] = [await signUp(t), await signUp(t)];
    const g = (await a.call('GET', '/v1/groups')).json.items[0];
    expect((await a.call('POST', `/v1/groups/${g.id}/join`)).json).toMatchObject({ joined: true, memberCount: 1 });
    expect((await a.call('POST', `/v1/groups/${g.id}/join`)).json).toMatchObject({ joined: true, memberCount: 1 }); // again: same
    expect((await b.call('POST', `/v1/groups/${g.id}/join`)).json.memberCount).toBe(2);
    expect((await a.call('GET', '/v1/groups?filter=mine')).json.items.map((x: { id: string }) => x.id)).toEqual([g.id]);
    expect((await a.call('DELETE', `/v1/groups/${g.id}/join`)).json).toMatchObject({ joined: false, memberCount: 1 });
    expect((await a.call('DELETE', `/v1/groups/${g.id}/join`)).json.memberCount).toBe(1); // leaving twice does not go below
    expect((await a.call('POST', `/v1/groups/${crypto.randomUUID()}/join`)).status).toBe(404);
    expect((await a.call('GET', '/v1/groups/not-an-id')).status).toBe(400);
  });

  it('counts members exactly when many people join at the same moment', async () => {
    const g = (await (await signUp(t)).call('GET', '/v1/groups')).json.items[1];
    const people = await Promise.all(Array.from({ length: 10 }, () => signUp(t)));
    await Promise.all(people.flatMap((p) => [p.call('POST', `/v1/groups/${g.id}/join`), p.call('POST', `/v1/groups/${g.id}/join`)]));
    expect((await people[0]!.call('GET', `/v1/groups/${g.id}`)).json.memberCount).toBe(10);
  });
});

describe('stories', () => {
  it('shows friends-only stories to friends and hides them from strangers', async () => {
    const author = await signUp(t, { name: 'Story Teller' });
    const friend = await signUp(t);
    const stranger = await signUp(t);
    await befriend(author, friend);
    const made = await author.call('POST', '/v1/stories', { bgColor: 'green', caption: 'Eid Mubarak!', audience: 'friends' });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ caption: 'Eid Mubarak!', bgColor: 'green', audience: 'friends', author: { id: author.id } });
    expect(Date.parse(made.json.expiresAt) - Date.parse(made.json.createdAt)).toBe(24 * 3600 * 1000);

    const rail = (await friend.call('GET', '/v1/stories')).json.items;
    expect(rail).toHaveLength(1);
    expect(rail[0]).toMatchObject({ author: { id: author.id }, count: 1, hasUnseen: true, preview: { mediaUrl: null, bgColor: 'green', caption: 'Eid Mubarak!' } });
    expect((await stranger.call('GET', '/v1/stories')).json.items).toEqual([]);
    expect((await stranger.call('GET', `/v1/stories/by/${author.id}`)).json.items).toEqual([]);
    expect((await stranger.call('POST', `/v1/stories/${made.json.id}/view`)).status).toBe(404);
    expect((await stranger.call('POST', `/v1/stories/${made.json.id}/like`)).status).toBe(404);

    // watching marks it as seen
    expect((await friend.call('GET', `/v1/stories/by/${author.id}`)).json.items[0].viewer.seen).toBe(false);
    await friend.call('POST', `/v1/stories/${made.json.id}/view`);
    expect((await friend.call('GET', '/v1/stories')).json.items[0].hasUnseen).toBe(false);
    // my own story is in my rail too, and is never "unseen"
    expect((await author.call('GET', '/v1/stories')).json.items[0]).toMatchObject({ author: { id: author.id }, hasUnseen: false });
  });

  it('shows public stories to anybody who opens that person, but not in the rail', async () => {
    const author = await signUp(t);
    const stranger = await signUp(t);
    const s = (await author.call('POST', '/v1/stories', { bgColor: 'coral', caption: 'Open to all', audience: 'public' })).json;
    expect((await stranger.call('GET', `/v1/stories/by/${author.id}`)).json.items.map((x: { id: string }) => x.id)).toEqual([s.id]);
    expect((await stranger.call('GET', '/v1/stories')).json.items).toEqual([]);
    expect((await stranger.call('POST', `/v1/stories/${s.id}/like`)).status).toBe(200);
    expect((await stranger.call('GET', `/v1/stories/by/${author.id}`)).json.items[0].viewer.liked).toBe(true);
    await stranger.call('DELETE', `/v1/stories/${s.id}/like`);
    expect((await stranger.call('GET', `/v1/stories/by/${author.id}`)).json.items[0].viewer.liked).toBe(false);
  });

  it('hides stories after 24 hours', async () => {
    const author = await signUp(t);
    const friend = await signUp(t);
    await befriend(author, friend);
    await author.call('POST', '/v1/stories', { bgColor: 'blue', caption: 'short lived', audience: 'friends' });
    expect((await friend.call('GET', '/v1/stories')).json.items).toHaveLength(1);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 24 * 3600 * 1000 + 60_000);
      // (the old login token has expired by now, so sign in again with a fresh one)
      const later = caller(t.app, await signAccessToken(t.deps, friend.id));
      expect((await later('GET', '/v1/stories')).json.items).toEqual([]);
      expect((await later('GET', `/v1/stories/by/${author.id}`)).json.items).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides stories from people who blocked you or whom you blocked', async () => {
    const author = await signUp(t);
    const friend = await signUp(t);
    await befriend(author, friend);
    await author.call('POST', '/v1/stories', { bgColor: 'green', caption: 'hello', audience: 'public' });
    await friend.call('POST', `/v1/users/${author.id}/block`);
    expect((await friend.call('GET', `/v1/stories/by/${author.id}`)).json.items).toEqual([]);
    expect((await author.call('GET', '/v1/stories')).json.items.every((i: { author: { id: string } }) => i.author.id === author.id)).toBe(true);
  });

  it('accepts one https link, and nothing dangerous', async () => {
    const a = await signUp(t);
    const ok = await a.call('POST', '/v1/stories', { bgColor: 'green', caption: 'Event', link: { url: 'https://banglarmokh.example/event', title: 'Event page' } });
    expect(ok.status).toBe(201);
    expect(ok.json.link).toEqual({ url: 'https://banglarmokh.example/event', title: 'Event page' });
    const noTitle = await a.call('POST', '/v1/stories', { bgColor: 'green', link: { url: 'https://example.org/a' } });
    expect(noTitle.json.link.title).toBe('example.org');
    for (const url of ['http://example.org', 'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'https://user:pass@example.org/', 'ftp://example.org', 'https://localhost', '//evil.example', 'not a url']) {
      expect((await a.call('POST', '/v1/stories', { bgColor: 'green', link: { url } })).status, url).toBe(400);
    }
  });

  it('checks the rest of the story', async () => {
    const a = await signUp(t);
    expect((await a.call('POST', '/v1/stories', { caption: 'nothing to show' })).status).toBe(400); // needs a photo or colour
    expect((await a.call('POST', '/v1/stories', { bgColor: 'pink' })).status).toBe(400);
    expect((await a.call('POST', '/v1/stories', { bgColor: 'green', caption: 'x'.repeat(141) })).status).toBe(400);
    expect((await a.call('POST', '/v1/stories', { bgColor: 'green', caption: 'IBAN PT50 0002 0123 1234 5678 9015 4', audience: 'public' })).json.error.code).toBe('sensitive_data');
    const photo = await uploadImage(t, a);
    expect((await a.call('POST', '/v1/stories', { mediaUrl: photo, caption: 'photo story' })).status).toBe(201);
    const other = await signUp(t);
    expect((await other.call('POST', '/v1/stories', { mediaUrl: photo })).status).toBe(422); // not their file
  });

  it('only the author can delete a story', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const s = (await a.call('POST', '/v1/stories', { bgColor: 'green', audience: 'public' })).json;
    expect((await b.call('DELETE', `/v1/stories/${s.id}`)).status).toBe(403);
    expect((await a.call('DELETE', `/v1/stories/${s.id}`)).status).toBe(200);
    expect((await b.call('GET', `/v1/stories/by/${a.id}`)).json.items).toEqual([]);
    expect((await a.call('DELETE', `/v1/stories/${s.id}`)).status).toBe(404);
  });
});

describe('notifications', () => {
  it('lists newest first, pages, and marks one or all as read', async () => {
    const a = await signUp(t);
    const people = await Promise.all(Array.from({ length: 5 }, () => signUp(t)));
    for (const p of people) await p.call('POST', '/v1/friends/requests', { userId: a.id });
    const first = (await a.call('GET', '/v1/notifications?limit=2')).json;
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    expect(first.items[0].createdAt >= first.items[1].createdAt).toBe(true);
    expect(first.items[0]).toMatchObject({ type: 'friend_request', read: false, actor: { id: people[4]!.id } });
    const second = (await a.call('GET', `/v1/notifications?limit=2&cursor=${first.nextCursor}`)).json;
    expect(second.items.map((n: { id: string }) => n.id)).not.toContain(first.items[0].id);

    expect((await a.call('GET', '/v1/me/counters')).json.notifications).toBe(5);
    expect((await a.call('POST', `/v1/notifications/${first.items[0].id}/read`)).status).toBe(200);
    expect((await a.call('GET', '/v1/me/counters')).json.notifications).toBe(4);
    await a.call('POST', '/v1/notifications/read-all');
    expect((await a.call('GET', '/v1/me/counters')).json.notifications).toBe(0);
  });

  it('never lets one person read or change the notifications of another', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const c = await signUp(t);
    await b.call('POST', '/v1/friends/requests', { userId: a.id });
    const n = (await a.call('GET', '/v1/notifications')).json.items[0];
    expect((await c.call('GET', '/v1/notifications')).json.items).toEqual([]);
    await c.call('POST', `/v1/notifications/${n.id}/read`); // someone else's id: silently ignored
    expect((await a.call('GET', '/v1/notifications')).json.items[0].read).toBe(false);
    await c.call('POST', '/v1/notifications/read-all');
    expect((await a.call('GET', '/v1/me/counters')).json.notifications).toBe(1);
  });
});
