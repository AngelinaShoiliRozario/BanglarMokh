import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, signUp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('friend requests', () => {
  it('send, see, accept: both become friends, the sender is told', async () => {
    const a = await signUp(t, { name: 'Alice Sender' });
    const b = await signUp(t, { name: 'Bob Receiver' });
    const sent = await a.call('POST', '/v1/friends/requests', { userId: b.id });
    expect(sent.json.status).toBe('requested');

    const incoming = (await b.call('GET', '/v1/friends/requests')).json.items;
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ id: sent.json.requestId, user: { id: a.id, name: 'Alice Sender' } });

    expect((await b.call('POST', `/v1/friends/requests/${sent.json.requestId}/accept`)).status).toBe(200);
    expect((await a.call('GET', '/v1/friends')).json).toMatchObject({ total: 1, items: [{ user: { id: b.id } }] });
    expect((await b.call('GET', '/v1/friends')).json.items[0].user.id).toBe(a.id);
    expect((await b.call('GET', '/v1/friends/requests')).json.items).toHaveLength(0);
    expect((await a.call('GET', '/v1/notifications')).json.items.some((n: { type: string }) => n.type === 'friend_accepted')).toBe(true);
    // answered once only
    expect((await b.call('POST', `/v1/friends/requests/${sent.json.requestId}/accept`)).json.error.code).toBe('not_pending');
  });

  it('refuses nonsense: yourself, a stranger id, twice, already friends', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    expect((await a.call('POST', '/v1/friends/requests', { userId: a.id })).json.error.code).toBe('self_request');
    expect((await a.call('POST', '/v1/friends/requests', { userId: crypto.randomUUID() })).status).toBe(404);
    expect((await a.call('POST', '/v1/friends/requests', { userId: 'not-an-id' })).status).toBe(400);
    const first = await a.call('POST', '/v1/friends/requests', { userId: b.id });
    const again = await a.call('POST', '/v1/friends/requests', { userId: b.id });
    expect(again.json.requestId).toBe(first.json.requestId); // repeating is harmless
    expect((await b.call('GET', '/v1/friends/requests')).json.items).toHaveLength(1); // still one
    await befriend(a, b);
    expect((await a.call('POST', '/v1/friends/requests', { userId: b.id })).json.error.code).toBe('already_friends');
  });

  it('asking someone who already asked you makes you friends at once', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await a.call('POST', '/v1/friends/requests', { userId: b.id });
    const back = await b.call('POST', '/v1/friends/requests', { userId: a.id });
    expect(back.json.status).toBe('friends');
    expect((await a.call('GET', '/v1/friends')).json.total).toBe(1);
  });

  it('only the receiver can accept or decline, only the sender can cancel', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const c = await signUp(t);
    const id = (await a.call('POST', '/v1/friends/requests', { userId: b.id })).json.requestId;
    expect((await a.call('POST', `/v1/friends/requests/${id}/accept`)).status).toBe(404); // the sender cannot accept
    expect((await c.call('POST', `/v1/friends/requests/${id}/accept`)).status).toBe(404); // a stranger cannot either
    expect((await c.call('DELETE', `/v1/friends/requests/${id}`)).status).toBe(404);
    expect((await b.call('DELETE', `/v1/friends/requests/${id}`)).status).toBe(404); // the receiver cannot "cancel"
    expect((await a.call('DELETE', `/v1/friends/requests/${id}`)).status).toBe(200); // the sender can
    expect((await b.call('GET', '/v1/friends/requests')).json.items).toHaveLength(0);
    expect((await a.call('GET', '/v1/friends')).json.total).toBe(0);
  });

  it('decline hides the request, and the sender may ask again later', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const id = (await a.call('POST', '/v1/friends/requests', { userId: b.id })).json.requestId;
    expect((await b.call('POST', `/v1/friends/requests/${id}/decline`)).status).toBe(200);
    expect((await b.call('GET', '/v1/friends/requests')).json.items).toHaveLength(0);
    const second = await a.call('POST', '/v1/friends/requests', { userId: b.id });
    expect(second.status).toBe(200);
    expect((await b.call('GET', '/v1/friends/requests')).json.items).toHaveLength(1);
  });

  it('unfriend removes the friendship for both sides', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    expect((await a.call('DELETE', `/v1/friends/${b.id}`)).status).toBe(200);
    expect((await a.call('GET', '/v1/friends')).json.total).toBe(0);
    expect((await b.call('GET', '/v1/friends')).json.total).toBe(0);
    expect((await a.call('GET', `/v1/users/${b.id}`)).json.relation).toBe('none');
  });
});

describe('suggestions', () => {
  it('suggests people, shows a home district only when it is the same as yours, and ranks same-district first', async () => {
    const me = await signUp(t, { name: 'Me Myself', district: 'Noakhali', city: 'Lisbon' });
    const same = await signUp(t, { name: 'Same District', district: 'Noakhali', city: 'Porto' });
    const diff = await signUp(t, { name: 'Different District', district: 'Dhaka', city: 'Lisbon' }); // same city, other district
    const list = (await me.call('GET', '/v1/friends/suggestions')).json.items as Array<{ user: { id: string }; district: string | null; requested: boolean }>;
    const s = list.find((x) => x.user.id === same.id)!;
    const d = list.find((x) => x.user.id === diff.id)!;
    expect(s.district).toBe('Noakhali');
    expect(d.district).toBeNull(); // we do not reveal where a stranger comes from
    expect(list.findIndex((x) => x.user.id === same.id)).toBeLessThan(list.findIndex((x) => x.user.id === diff.id));
    expect(list.some((x) => x.user.id === me.id)).toBe(false); // never yourself
  });

  it('leaves out friends and blocked people, and marks people you already asked', async () => {
    const me = await signUp(t);
    const friend = await signUp(t);
    const blocked = await signUp(t);
    const asked = await signUp(t);
    await befriend(me, friend);
    await me.call('POST', `/v1/users/${blocked.id}/block`);
    await me.call('POST', '/v1/friends/requests', { userId: asked.id });
    const list = (await me.call('GET', '/v1/friends/suggestions')).json.items as Array<{ user: { id: string }; requested: boolean; requestId: string | null }>;
    const ids = list.map((x) => x.user.id);
    expect(ids).not.toContain(friend.id);
    expect(ids).not.toContain(blocked.id);
    const a = list.find((x) => x.user.id === asked.id)!;
    expect(a.requested).toBe(true);
    expect(a.requestId).toBeTruthy();
  });

  it('counts mutual friends', async () => {
    const me = await signUp(t);
    const bridge = await signUp(t);
    const target = await signUp(t);
    await befriend(me, bridge);
    await befriend(bridge, target);
    const list = (await me.call('GET', '/v1/friends/suggestions')).json.items as Array<{ user: { id: string }; mutualCount: number }>;
    expect(list.find((x) => x.user.id === target.id)?.mutualCount).toBe(1);
  });
});
