import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, signUp, upload, uploadImage, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const text = (p: Person, chatId: string, body: string) => p.call('POST', `/v1/chats/${chatId}/messages`, { type: 'text', text: body });
async function direct(a: Person, b: Person): Promise<string> {
  const res = await a.call('POST', '/v1/chats/direct', { userId: b.id });
  if (res.status !== 200) throw new Error(`direct failed ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.id;
}
async function friendsTrio() {
  const a = await signUp(t, { name: 'Anwar' });
  const b = await signUp(t, { name: 'Bithi' });
  const c = await signUp(t, { name: 'Chandra' });
  await befriend(a, b);
  await befriend(a, c);
  await befriend(b, c);
  return { a, b, c };
}

describe('direct chats', () => {
  it('only friends can message each other (no scam messages from strangers)', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const res = await a.call('POST', '/v1/chats/direct', { userId: b.id });
    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe('friends_only');
    await befriend(a, b);
    const ok = await a.call('POST', '/v1/chats/direct', { userId: b.id });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ kind: 'direct', peer: { id: b.id }, memberCount: 2, unreadCount: 0 });
    // opening it again, from either side, gives the same chat
    expect((await a.call('POST', '/v1/chats/direct', { userId: b.id })).json.id).toBe(ok.json.id);
    expect((await b.call('POST', '/v1/chats/direct', { userId: a.id })).json.id).toBe(ok.json.id);
    expect((await a.call('POST', '/v1/chats/direct', { userId: a.id })).status).toBe(422);
    expect((await a.call('POST', '/v1/chats/direct', { userId: crypto.randomUUID() })).status).toBe(404);
  });

  it('two people opening the chat at the same moment still get one chat', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const [x, y] = await Promise.all([a.call('POST', '/v1/chats/direct', { userId: b.id }), b.call('POST', '/v1/chats/direct', { userId: a.id })]);
    expect(x.status).toBe(200);
    expect(y.status).toBe(200);
    expect(x.json.id).toBe(y.json.id);
    expect((await a.call('GET', '/v1/chats')).json.items).toHaveLength(1);
  });

  it('sends messages, counts unread, and shows "seen"', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);

    const m1 = await text(a, id, 'Salam, are you free today?');
    expect(m1.status).toBe(201);
    expect(m1.json).toMatchObject({ type: 'text', text: 'Salam, are you free today?', sender: { id: a.id }, seenBy: 0 });
    const m2 = await text(a, id, 'Call me when you can');

    const list = (await b.call('GET', '/v1/chats')).json.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id, unreadCount: 2, lastMessage: { text: 'Call me when you can', senderName: a.name } });
    expect((await b.call('GET', '/v1/me/counters')).json.chats).toBe(1);
    expect((await b.call('GET', '/v1/chats?filter=unread')).json.items).toHaveLength(1);
    expect((await a.call('GET', '/v1/chats?filter=unread')).json.items).toHaveLength(0); // my own messages are not "unread"

    expect((await b.call('GET', `/v1/chats/${id}/messages`)).json.items.map((m: { text: string }) => m.text)).toEqual(['Salam, are you free today?', 'Call me when you can']); // oldest first

    await b.call('POST', `/v1/chats/${id}/read`, { messageId: m2.json.id });
    expect((await b.call('GET', '/v1/chats')).json.items[0].unreadCount).toBe(0);
    expect((await b.call('GET', '/v1/me/counters')).json.chats).toBe(0);
    const seen = (await a.call('GET', `/v1/chats/${id}/messages`)).json.items;
    expect(seen.every((m: { seenBy: number }) => m.seenBy === 1)).toBe(true);

    // marking an older message as read never moves the marker backwards
    await b.call('POST', `/v1/chats/${id}/read`, { messageId: m1.json.id });
    expect((await b.call('GET', '/v1/chats')).json.items[0].unreadCount).toBe(0);
  });

  it('pages through old messages and polls for new ones', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);
    for (let i = 1; i <= 5; i++) await text(a, id, `m${i}`);
    const last = (await b.call('GET', `/v1/chats/${id}/messages?limit=2`)).json;
    expect(last.items.map((m: { text: string }) => m.text)).toEqual(['m4', 'm5']);
    expect(last.hasMore).toBe(true);
    const older = (await b.call('GET', `/v1/chats/${id}/messages?limit=2&before=${last.items[0].id}`)).json;
    expect(older.items.map((m: { text: string }) => m.text)).toEqual(['m2', 'm3']);
    const oldest = (await b.call('GET', `/v1/chats/${id}/messages?limit=2&before=${older.items[0].id}`)).json;
    expect(oldest.items.map((m: { text: string }) => m.text)).toEqual(['m1']);
    expect(oldest.hasMore).toBe(false);
    await text(a, id, 'm6');
    const fresh = (await b.call('GET', `/v1/chats/${id}/messages?after=${last.items[1].id}`)).json;
    expect(fresh.items.map((m: { text: string }) => m.text)).toEqual(['m6']);
  });

  it('keeps outsiders out: no reading, writing or marking in a chat you are not part of', async () => {
    const { a, b, c } = await friendsTrio();
    const id = await direct(a, b);
    const m = await text(a, id, 'private words');
    expect((await c.call('GET', `/v1/chats/${id}`)).status).toBe(404);
    expect((await c.call('GET', `/v1/chats/${id}/messages`)).status).toBe(404);
    expect((await text(c, id, 'hello from outside')).status).toBe(404);
    expect((await c.call('POST', `/v1/chats/${id}/read`, { messageId: m.json.id })).status).toBe(404);
    expect((await c.call('PUT', `/v1/chats/${id}/mute`, { muted: true })).status).toBe(404);
    expect((await c.call('GET', '/v1/chats')).json.items).toHaveLength(0);
    // a message id from another chat cannot be used as a read marker
    const other = await direct(b, c);
    expect((await b.call('POST', `/v1/chats/${other}/read`, { messageId: m.json.id })).status).toBe(404);
  });

  it('stops all messages once you unfriend or block', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);
    expect((await text(a, id, 'still friends')).status).toBe(201);
    await a.call('DELETE', `/v1/friends/${b.id}`);
    const res = await text(b, id, 'are you there?');
    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe('not_friends');
    await befriend(a, b);
    await a.call('POST', `/v1/users/${b.id}/block`);
    expect((await text(b, id, 'please')).status).toBe(403);
    expect((await text(a, id, 'sorry')).status).toBe(403);
  });

  it('checks messages: empty text, too long, files without a link, other people\'s files', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);
    expect((await text(a, id, '   ')).status).toBe(400);
    expect((await text(a, id, 'x'.repeat(4001))).status).toBe(400);
    expect((await a.call('POST', `/v1/chats/${id}/messages`, { type: 'photo' })).status).toBe(400);
    expect((await a.call('POST', `/v1/chats/${id}/messages`, { type: 'wizard', text: 'hi' })).status).toBe(400);
    const theirs = await uploadImage(t, b);
    const res = await a.call('POST', `/v1/chats/${id}/messages`, { type: 'photo', mediaUrl: theirs });
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe('bad_media');
    const mine = await uploadImage(t, a);
    const ok = await a.call('POST', `/v1/chats/${id}/messages`, { type: 'photo', mediaUrl: mine });
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ type: 'photo', mediaUrl: mine });
    // a picture cannot be sent as a voice message
    expect((await a.call('POST', `/v1/chats/${id}/messages`, { type: 'voice', mediaUrl: mine, durationSec: 3 })).status).toBe(422);
  });

  it('sends voice messages', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);
    const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200, 1)]);
    const up = await upload(t, a, 'audio', webm, { filename: 'v.webm', mime: 'audio/webm' });
    expect(up.status).toBe(201);
    const res = await a.call('POST', `/v1/chats/${id}/messages`, { type: 'voice', mediaUrl: up.json.url, durationSec: 7 });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ type: 'voice', durationSec: 7 });
    expect((await b.call('GET', '/v1/chats')).json.items[0].lastMessage.type).toBe('voice');
  });

  it('shares a post only if it is public, or it is your own', async () => {
    const { a, b, c } = await friendsTrio();
    const id = await direct(a, b);
    const pub = (await c.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Free language class on Sunday' })).json;
    const priv = (await c.call('POST', '/v1/posts', { kind: 'post', audience: 'friends', text: 'only for friends' })).json;
    const mine = (await a.call('POST', '/v1/posts', { kind: 'post', audience: 'friends', text: 'my own friends post' })).json;

    const ok = await a.call('POST', `/v1/chats/${id}/messages`, { type: 'post', postId: pub.id });
    expect(ok.status).toBe(201);
    expect(ok.json.post).toMatchObject({ id: pub.id, text: 'Free language class on Sunday', authorName: 'Chandra' });
    expect((await a.call('GET', `/v1/posts/${pub.id}`)).json.shareCount).toBe(1);

    const denied = await a.call('POST', `/v1/chats/${id}/messages`, { type: 'post', postId: priv.id });
    expect(denied.status).toBe(403); // a friends-only post of someone else must not leak through chat
    expect(denied.json.error.code).toBe('not_shareable');
    expect((await a.call('POST', `/v1/chats/${id}/messages`, { type: 'post', postId: mine.id })).status).toBe(201);
    expect((await a.call('POST', `/v1/chats/${id}/messages`, { type: 'post', postId: crypto.randomUUID() })).status).toBe(404);
  });

  it('mute removes a chat from the unread badge but keeps the messages', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);
    await text(a, id, 'hey');
    expect((await b.call('GET', '/v1/me/counters')).json.chats).toBe(1);
    expect((await b.call('PUT', `/v1/chats/${id}/mute`, { muted: true })).status).toBe(200);
    expect((await b.call('GET', '/v1/me/counters')).json.chats).toBe(0);
    const row = (await b.call('GET', '/v1/chats')).json.items[0];
    expect(row).toMatchObject({ muted: true, unreadCount: 1 });
    await b.call('PUT', `/v1/chats/${id}/mute`, { muted: false });
    expect((await b.call('GET', '/v1/me/counters')).json.chats).toBe(1);
  });

  it('searches chats by the name of the other person', async () => {
    const a = await signUp(t);
    const b = await signUp(t, { name: 'Zahid Karim' });
    const c = await signUp(t, { name: 'Mina Begum' });
    await befriend(a, b);
    await befriend(a, c);
    await direct(a, b);
    await direct(a, c);
    expect((await a.call('GET', '/v1/chats?q=zahid')).json.items.map((x: { title: string }) => x.title)).toEqual(['Zahid Karim']);
  });
});

describe('group chats', () => {
  it('creates a group: creator is admin, members are told, a system message starts it', async () => {
    const { a, b, c } = await friendsTrio();
    const res = await a.call('POST', '/v1/chats/group', { name: '16 Dec Program Team', memberIds: [b.id, c.id] });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ kind: 'group', title: '16 Dec Program Team', memberCount: 3 });
    const detail = (await a.call('GET', `/v1/chats/${res.json.id}`)).json;
    expect(detail.viewerRole).toBe('admin');
    expect(detail.adminsOnlyEdit).toBe(true);
    expect(detail.members.find((m: { user: { id: string } }) => m.user.id === a.id).role).toBe('admin');
    expect(detail.members.filter((m: { role: string }) => m.role === 'member')).toHaveLength(2);
    expect((await b.call('GET', `/v1/chats/${res.json.id}`)).json.viewerRole).toBe('member');
    expect((await b.call('GET', '/v1/notifications')).json.items.some((n: { type: string; data: { groupName?: string } }) => n.type === 'group_added' && n.data.groupName === '16 Dec Program Team')).toBe(true);
    expect((await b.call('GET', `/v1/chats/${res.json.id}/messages`)).json.items[0].type).toBe('system');
    expect((await b.call('GET', '/v1/chats?filter=groups')).json.items).toHaveLength(1);
  });

  it('needs at least 2 friends, and only your own friends', async () => {
    const { a, b } = await friendsTrio();
    const stranger = await signUp(t);
    expect((await a.call('POST', '/v1/chats/group', { name: 'Tiny', memberIds: [b.id] })).status).toBe(400);
    expect((await a.call('POST', '/v1/chats/group', { name: 'Tiny', memberIds: [b.id, b.id] })).status).toBe(422);
    const res = await a.call('POST', '/v1/chats/group', { name: 'Sneaky', memberIds: [b.id, stranger.id] });
    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe('friends_only');
    expect((await a.call('POST', '/v1/chats/group', { name: 'X', memberIds: [b.id, stranger.id] })).status).toBe(400); // name too short
  });

  it('members talk in the group and everybody sees it', async () => {
    const { a, b, c } = await friendsTrio();
    const id = (await a.call('POST', '/v1/chats/group', { name: 'Study circle', memberIds: [b.id, c.id] })).json.id;
    expect((await text(b, id, 'Who is coming on Friday?')).status).toBe(201);
    expect((await c.call('GET', `/v1/chats/${id}/messages`)).json.items.at(-1)).toMatchObject({ text: 'Who is coming on Friday?', sender: { id: b.id } });
    expect((await c.call('GET', '/v1/chats')).json.items[0]).toMatchObject({ unreadCount: 2, lastMessage: { senderName: 'Bithi' } }); // system message + text
  });

  it('only admins may rename while "only admins can edit" is on; admins can switch it off', async () => {
    const { a, b, c } = await friendsTrio();
    const id = (await a.call('POST', '/v1/chats/group', { name: 'Old name', memberIds: [b.id, c.id] })).json.id;
    expect((await b.call('PATCH', `/v1/chats/${id}`, { name: 'Hacked' })).status).toBe(403);
    expect((await b.call('PATCH', `/v1/chats/${id}`, { adminsOnlyEdit: false })).status).toBe(403); // a member cannot change the rule
    expect((await a.call('PATCH', `/v1/chats/${id}`, { name: 'New name' })).json.title).toBe('New name');
    expect((await a.call('PATCH', `/v1/chats/${id}`, { adminsOnlyEdit: false })).json.adminsOnlyEdit).toBe(false);
    expect((await b.call('PATCH', `/v1/chats/${id}`, { name: 'Member rename' })).json.title).toBe('Member rename');
    expect((await b.call('PATCH', `/v1/chats/${id}`, { name: 'x' })).status).toBe(400);
  });

  it('adds members (friends of the adder only) and lets people leave', async () => {
    const { a, b, c } = await friendsTrio();
    const d = await signUp(t, { name: 'Dilruba' });
    const stranger = await signUp(t);
    await befriend(a, d);
    const id = (await a.call('POST', '/v1/chats/group', { name: 'Team', memberIds: [b.id, c.id] })).json.id;
    expect((await b.call('POST', `/v1/chats/${id}/members`, { userIds: [d.id] })).status).toBe(403); // admins only (default)
    expect((await a.call('POST', `/v1/chats/${id}/members`, { userIds: [stranger.id] })).status).toBe(403);
    const added = await a.call('POST', `/v1/chats/${id}/members`, { userIds: [d.id] });
    expect(added.status).toBe(200);
    expect(added.json.memberCount).toBe(4);
    expect((await a.call('POST', `/v1/chats/${id}/members`, { userIds: [d.id] })).json.memberCount).toBe(4); // adding twice changes nothing

    expect((await c.call('DELETE', `/v1/chats/${id}/members/${b.id}`)).status).toBe(403); // a member cannot remove another
    expect((await c.call('DELETE', `/v1/chats/${id}/members/${c.id}`)).status).toBe(200); // but can leave
    expect((await c.call('GET', `/v1/chats/${id}`)).status).toBe(404); // after leaving the chat is gone for them
    expect((await text(c, id, 'still here?')).status).toBe(404);
    expect((await a.call('DELETE', `/v1/chats/${id}/members/${b.id}`)).status).toBe(200); // an admin can remove
    expect((await a.call('GET', `/v1/chats/${id}`)).json.memberCount).toBe(2);
  });

  it('makes someone else admin, and when the last admin leaves another member takes over', async () => {
    const { a, b, c } = await friendsTrio();
    const id = (await a.call('POST', '/v1/chats/group', { name: 'Admins', memberIds: [b.id, c.id] })).json.id;
    expect((await b.call('POST', `/v1/chats/${id}/admins/${c.id}`)).status).toBe(403);
    expect((await a.call('POST', `/v1/chats/${id}/admins/${b.id}`)).status).toBe(200);
    expect((await b.call('GET', `/v1/chats/${id}`)).json.viewerRole).toBe('admin');
    // everybody who is an admin leaves; a group never stays without one
    await a.call('DELETE', `/v1/chats/${id}/members/${a.id}`);
    await b.call('DELETE', `/v1/chats/${id}/members/${b.id}`);
    expect((await c.call('GET', `/v1/chats/${id}`)).json.viewerRole).toBe('admin');
  });

  it('refuses admin-only actions on a direct chat', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await befriend(a, b);
    const id = await direct(a, b);
    expect((await a.call('PATCH', `/v1/chats/${id}`, { name: 'Renamed' })).status).toBe(422);
    expect((await a.call('POST', `/v1/chats/${id}/members`, { userIds: [b.id] })).status).toBe(422);
  });
});
