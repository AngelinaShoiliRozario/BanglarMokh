import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { befriend, createTestApp, hasFfmpeg, makePng, makeVideo, signUp, upload, uploadImage, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const ids = (res: { json: { items: Array<{ id: string }> } }) => res.json.items.map((p) => p.id);
const mk = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Hello', ...body });

describe('creating posts', () => {
  it('creates a public post and returns it in the feed shape', async () => {
    const a = await signUp(t, { name: 'Writer One', city: 'Porto' });
    const res = await mk(a, { text: 'Where can I learn Portuguese for free?', topic: 'language' });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({
      kind: 'post', audience: 'public', topic: 'language', city: 'Porto', solved: false, likeCount: 0, replyCount: 0,
      author: { id: a.id, name: 'Writer One' }, viewer: { liked: false, saved: false },
    });
    expect(JSON.stringify(res.json)).not.toMatch(/deletedAt|status|authorId|phone/);
  });

  it('checks the request', async () => {
    const a = await signUp(t);
    expect((await mk(a, { text: '' })).status).toBe(400);
    expect((await mk(a, { text: '   ' })).status).toBe(400);
    expect((await mk(a, { text: 'x'.repeat(2001) })).status).toBe(400);
    expect((await mk(a, { kind: 'help' })).status).toBe(400); // a question needs a topic
    expect((await mk(a, { audience: 'group' })).status).toBe(400); // a group post needs a group
    expect((await mk(a, { audience: 'everyone' })).status).toBe(400);
    expect((await mk(a, { media: [{ type: 'image', url: 'https://evil.example/x.png' }] })).status).toBe(400);
    expect((await mk(a, { media: { type: 'image', url: `/uploads/${'b'.repeat(32)}.webp` } })).status).toBe(400); // it must be a list
  });

  it('refuses bank, card and passport numbers in public posts (but not in friends-only posts)', async () => {
    const a = await signUp(t);
    for (const text of [
      'My card is 4111 1111 1111 1111 please help',
      'IBAN PT50 0002 0123 1234 5678 9015 4',
      'passport number N1234567 expires soon',
    ]) {
      const res = await mk(a, { text });
      expect(res.status, text).toBe(422);
      expect(res.json.error.code).toBe('sensitive_data');
    }
    expect((await mk(a, { text: 'Call me on 912345678 tonight', audience: 'friends' })).status).toBe(201);
    expect((await mk(a, { text: 'I have 3 years of experience and 2 children' })).status).toBe(201); // normal numbers are fine
  });

  it('only lets you attach pictures that you uploaded yourself', async () => {
    const a = await signUp(t);
    const res = await mk(a, { media: [{ type: 'image', url: `/uploads/${'b'.repeat(32)}.webp` }] });
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe('bad_media');
  });
});

describe('who sees which post', () => {
  it('public, friends-only and group posts follow their audience', async () => {
    const author = await signUp(t, { name: 'Audience Author' });
    const friend = await signUp(t);
    const stranger = await signUp(t);
    await befriend(author, friend);

    const pub = (await mk(author, { text: 'public one' })).json.id;
    const fr = (await mk(author, { text: 'friends one', audience: 'friends' })).json.id;

    expect(ids(await friend.call('GET', '/v1/feed'))).toEqual(expect.arrayContaining([pub, fr]));
    const s = ids(await stranger.call('GET', '/v1/feed'));
    expect(s).toContain(pub);
    expect(s).not.toContain(fr);
    expect((await stranger.call('GET', `/v1/posts/${fr}`)).status).toBe(404); // "not found", not "forbidden": no hints
    expect((await friend.call('GET', `/v1/posts/${fr}`)).status).toBe(200);
    expect(ids(await stranger.call('GET', `/v1/users/${author.id}/posts`))).toEqual([pub]);
    expect(ids(await friend.call('GET', `/v1/users/${author.id}/posts`))).toEqual(expect.arrayContaining([pub, fr]));
  });

  it('group posts are for members only', async () => {
    const author = await signUp(t);
    const member = await signUp(t);
    const outsider = await signUp(t);
    const groups = (await author.call('GET', '/v1/groups')).json.items;
    expect(groups).toHaveLength(8);
    const g = groups[0];

    // you must join first
    expect((await mk(author, { audience: 'group', groupId: g.id, text: 'hi group' })).status).toBe(403);
    expect((await author.call('POST', `/v1/groups/${g.id}/join`)).json.joined).toBe(true);
    await member.call('POST', `/v1/groups/${g.id}/join`);
    const post = await mk(author, { audience: 'group', groupId: g.id, text: 'Group news' });
    expect(post.status).toBe(201);
    expect(post.json.group).toEqual({ id: g.id, name: g.name });

    expect(ids(await member.call('GET', '/v1/feed'))).toContain(post.json.id);
    expect(ids(await outsider.call('GET', '/v1/feed'))).not.toContain(post.json.id);
    expect((await outsider.call('GET', `/v1/posts/${post.json.id}`)).status).toBe(404);
    expect(ids(await member.call('GET', `/v1/groups/${g.id}/posts`))).toEqual([post.json.id]);
    expect((await outsider.call('GET', `/v1/groups/${g.id}/posts`)).json.items).toEqual([]);

    // leaving the group closes the door again
    await member.call('DELETE', `/v1/groups/${g.id}/join`);
    expect((await member.call('GET', `/v1/posts/${post.json.id}`)).status).toBe(404);
  });

  it('people you blocked, and people who blocked you, disappear from the feed', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const post = (await mk(b, { text: 'seen before the block' })).json.id;
    expect(ids(await a.call('GET', '/v1/feed'))).toContain(post);
    await a.call('POST', `/v1/users/${b.id}/block`);
    expect(ids(await a.call('GET', '/v1/feed'))).not.toContain(post);
    expect((await a.call('GET', `/v1/posts/${post}`)).status).toBe(404);
    expect((await b.call('GET', '/v1/feed')).status).toBe(200);
  });

  it('pages through the feed with a cursor, newest first, without repeats', async () => {
    const a = await signUp(t);
    const viewer = await signUp(t);
    const made: string[] = [];
    for (let i = 0; i < 5; i++) made.push((await mk(a, { text: `page post ${i}` })).json.id);
    const first = (await viewer.call('GET', `/v1/users/${a.id}/posts?limit=2`)).json;
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = (await viewer.call('GET', `/v1/users/${a.id}/posts?limit=2&cursor=${first.nextCursor}`)).json;
    const third = (await viewer.call('GET', `/v1/users/${a.id}/posts?limit=2&cursor=${second.nextCursor}`)).json;
    const all = [...first.items, ...second.items, ...third.items].map((p: { id: string }) => p.id);
    expect(all).toEqual([...made].reverse());
    expect(third.nextCursor).toBeNull();
    expect((await viewer.call('GET', '/v1/feed?limit=500')).status).toBe(400);
  });

  it('filters the feed by kind and topic', async () => {
    const a = await signUp(t);
    const help = (await mk(a, { kind: 'help', topic: 'housing', text: 'Need a room' })).json.id;
    const chat = (await mk(a, { text: 'just chatting' })).json.id;
    const v = await signUp(t);
    expect(ids(await v.call('GET', '/v1/feed?kind=help'))).toContain(help);
    expect(ids(await v.call('GET', '/v1/feed?kind=help'))).not.toContain(chat);
    expect(ids(await v.call('GET', '/v1/feed?topic=housing'))).toContain(help);
  });
});

describe('reactions', () => {
  it('like and save can be repeated safely and never double count', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const id = (await mk(a, { text: 'like me' })).json.id;
    expect((await b.call('POST', `/v1/posts/${id}/like`)).json).toEqual({ liked: true, likeCount: 1 });
    expect((await b.call('POST', `/v1/posts/${id}/like`)).json).toEqual({ liked: true, likeCount: 1 }); // again: still 1
    expect((await a.call('POST', `/v1/posts/${id}/like`)).json.likeCount).toBe(2);
    expect((await b.call('GET', `/v1/posts/${id}`)).json.viewer.liked).toBe(true);
    expect((await b.call('DELETE', `/v1/posts/${id}/like`)).json).toEqual({ liked: false, likeCount: 1 });
    expect((await b.call('DELETE', `/v1/posts/${id}/like`)).json.likeCount).toBe(1); // removing twice does not go below
    await b.call('POST', `/v1/posts/${id}/save`);
    expect((await b.call('GET', `/v1/posts/${id}`)).json.viewer.saved).toBe(true);
    await b.call('POST', `/v1/posts/${id}/view`);
    await b.call('POST', `/v1/posts/${id}/view`);
    expect((await b.call('GET', `/v1/posts/${id}`)).json.viewCount).toBe(1); // one person counts once
  });

  it('many likes at the same moment still count exactly', async () => {
    const a = await signUp(t);
    const id = (await mk(a, { text: 'popular' })).json.id;
    const fans = await Promise.all(Array.from({ length: 8 }, () => signUp(t)));
    await Promise.all(fans.map((f) => f.call('POST', `/v1/posts/${id}/like`)));
    await Promise.all(fans.map((f) => f.call('POST', `/v1/posts/${id}/like`))); // everybody double-taps
    expect((await a.call('GET', `/v1/posts/${id}`)).json.likeCount).toBe(8);
  });

  it('you cannot react to a post you cannot see', async () => {
    const a = await signUp(t);
    const stranger = await signUp(t);
    const id = (await mk(a, { text: 'secret', audience: 'friends' })).json.id;
    expect((await stranger.call('POST', `/v1/posts/${id}/like`)).status).toBe(404);
    expect((await stranger.call('POST', `/v1/posts/${id}/save`)).status).toBe(404);
    expect((await stranger.call('POST', `/v1/posts/${id}/replies`, { text: 'hi' })).status).toBe(404);
  });

  it('only the author can delete a post', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const id = (await mk(a, { text: 'to delete' })).json.id;
    expect((await b.call('DELETE', `/v1/posts/${id}`)).status).toBe(404);
    expect((await a.call('GET', `/v1/posts/${id}`)).status).toBe(200);
    expect((await a.call('DELETE', `/v1/posts/${id}`)).status).toBe(200);
    expect((await a.call('GET', `/v1/posts/${id}`)).status).toBe(404);
  });
});

describe('questions and answers', () => {
  async function question() {
    const asker = await signUp(t, { name: 'Asker' });
    const helper = await signUp(t, { name: 'Helper' });
    const other = await signUp(t, { name: 'Other' });
    const q = (await mk(asker, { kind: 'help', topic: 'papers', text: 'How do I renew my residence card?' })).json;
    return { asker, helper, other, q };
  }

  it('answers, helpful votes, and choosing a solution', async () => {
    const { asker, helper, other, q } = await question();
    const a1 = await helper.call('POST', `/v1/posts/${q.id}/replies`, { text: 'Book on the AIMA site, take all papers.' });
    expect(a1.status).toBe(201);
    const a2 = await other.call('POST', `/v1/posts/${q.id}/replies`, { text: 'Maybe ask the lawyer?' });
    expect((await asker.call('GET', `/v1/posts/${q.id}`)).json.replyCount).toBe(2);

    // the asker is told about each answer
    const notes = (await asker.call('GET', '/v1/notifications')).json.items;
    expect(notes.filter((n: { type: string }) => n.type === 'answer')).toHaveLength(2);
    expect(notes[0].actor).toBeTruthy();

    expect((await asker.call('POST', `/v1/replies/${a1.json.id}/helpful`)).json).toEqual({ helpful: true, helpfulCount: 1 });
    expect((await asker.call('POST', `/v1/replies/${a1.json.id}/helpful`)).json.helpfulCount).toBe(1);

    // only the asker chooses, and not their own answer, and not somebody else's post
    expect((await helper.call('POST', `/v1/posts/${q.id}/solution`, { replyId: a1.json.id })).status).toBe(403);
    const own = await asker.call('POST', `/v1/posts/${q.id}/replies`, { text: 'Update: I found it myself' });
    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: own.json.id })).json.error.code).toBe('own_answer');
    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: crypto.randomUUID() })).status).toBe(404);

    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: a1.json.id })).status).toBe(200);
    const solved = (await other.call('GET', `/v1/posts/${q.id}`)).json;
    expect(solved.solved).toBe(true);
    expect(solved.solution).toMatchObject({ id: a1.json.id, author: { name: 'Helper' } });
    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: a2.json.id })).json.error.code).toBe('already_solved');

    const replies = (await other.call('GET', `/v1/posts/${q.id}/replies`)).json.items;
    expect(replies[0]).toMatchObject({ id: a1.json.id, isSolution: true }); // the accepted answer goes first
    expect((await helper.call('GET', `/v1/users/${helper.id}`)).json.helpedCount).toBe(1);
    expect((await helper.call('GET', '/v1/notifications')).json.items.some((n: { type: string }) => n.type === 'solution')).toBe(true);
  });

  it('a normal post has no "solution"', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const p = (await mk(a, { text: 'just a post' })).json;
    const r = await b.call('POST', `/v1/posts/${p.id}/replies`, { text: 'nice' });
    expect((await a.call('POST', `/v1/posts/${p.id}/solution`, { replyId: r.json.id })).json.error.code).toBe('not_a_question');
    expect((await a.call('GET', '/v1/notifications')).json.items[0].type).toBe('reply');
  });

  it('keeps a solution from another post out', async () => {
    const { asker, helper, q } = await question();
    const q2 = (await mk(asker, { kind: 'help', topic: 'health', text: 'Second question' })).json;
    const wrong = await helper.call('POST', `/v1/posts/${q2.id}/replies`, { text: 'answer for question two' });
    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: wrong.json.id })).status).toBe(404);
  });

  it('blocks bank numbers in answers to public questions', async () => {
    const { helper, q } = await question();
    const res = await helper.call('POST', `/v1/posts/${q.id}/replies`, { text: 'send money to PT50 0002 0123 1234 5678 9015 4' });
    expect(res.status).toBe(422);
    expect((await helper.call('POST', `/v1/posts/${q.id}/replies`, { text: '' })).status).toBe(400);
  });

  it('does not show answers of people you blocked', async () => {
    const { asker, helper, q } = await question();
    await helper.call('POST', `/v1/posts/${q.id}/replies`, { text: 'visible answer' });
    expect((await asker.call('GET', `/v1/posts/${q.id}/replies`)).json.items).toHaveLength(1);
    await asker.call('POST', `/v1/users/${helper.id}/block`);
    expect((await asker.call('GET', `/v1/posts/${q.id}/replies`)).json.items).toHaveLength(0);
  });
});

describe('posts with many pictures', () => {
  const shot = async (p: Person, width: number, height: number) => {
    const res = await upload(t, p, 'image', await makePng(width, height), { filename: 'a.png', mime: 'image/png' });
    return res.json.url as string;
  };
  const image = (url: string) => ({ type: 'image', url });

  it('keeps up to ten pictures in the order the author chose, with their size', async () => {
    const a = await signUp(t);
    const urls = [await shot(a, 120, 80), await shot(a, 80, 120), await shot(a, 100, 100)];
    const res = await mk(a, { text: 'Three photos', media: [urls[2]!, urls[0]!, urls[1]!].map(image) });
    expect(res.status).toBe(201);
    expect(res.json.media).toEqual([
      { type: 'image', url: urls[2], durationSec: null, width: 100, height: 100 },
      { type: 'image', url: urls[0], durationSec: null, width: 120, height: 80 },
      { type: 'image', url: urls[1], durationSec: null, width: 80, height: 120 },
    ]);
    const again = (await a.call('GET', `/v1/posts/${res.json.id}`)).json;
    expect(again.media.map((m: { url: string }) => m.url)).toEqual([urls[2], urls[0], urls[1]]);
    const inFeed = (await signUp(t).then((v) => v.call('GET', '/v1/feed'))).json.items.find((x: { id: string }) => x.id === res.json.id);
    expect(inFeed.media).toHaveLength(3);
  });

  it('a normal post can be only pictures (like Facebook), but a question or an empty post cannot', async () => {
    const a = await signUp(t);
    const only = await mk(a, { text: '', media: [image(await uploadImage(t, a))] });
    expect(only.status).toBe(201);
    expect(only.json.text).toBe('');
    expect(only.json.media).toHaveLength(1);
    // spaces count as no words
    expect((await mk(a, { text: '   ', media: [image(await uploadImage(t, a))] })).status).toBe(201);
    // nothing at all, or an empty list of pictures: refused
    expect((await mk(a, { text: '' })).status).toBe(400);
    expect((await mk(a, { text: '', media: [] })).status).toBe(400);
    // a question needs words, even with a picture
    expect((await mk(a, { kind: 'help', topic: 'housing', text: '', media: [image(await uploadImage(t, a))] })).status).toBe(400);
    // a picture-only post is read back and listed like any other
    const again = (await a.call('GET', `/v1/posts/${only.json.id}`)).json;
    expect(again.text).toBe('');
    const listed = (await signUp(t).then((v) => v.call('GET', '/v1/feed'))).json.items.find((x: { id: string }) => x.id === only.json.id);
    expect(listed.media).toHaveLength(1);
  });

  it('a post with no pictures has an empty list', async () => {
    const a = await signUp(t);
    expect((await mk(a, { text: 'words only' })).json.media).toEqual([]);
  });

  it('accepts ten pictures, refuses eleven', async () => {
    const a = await signUp(t);
    const urls: string[] = [];
    for (let i = 0; i < 10; i++) urls.push(await uploadImage(t, a));
    expect((await mk(a, { media: urls.map(image) })).status).toBe(201);
    urls.push(await uploadImage(t, a));
    expect((await mk(a, { media: urls.map(image) })).status).toBe(400);
  });

  it('does not mix a video with pictures, or take two videos, or the same file twice', async () => {
    const a = await signUp(t);
    const pic = await uploadImage(t, a);
    const pic2 = await uploadImage(t, a);
    const v = (n: string) => ({ type: 'video', url: `/uploads/${n.repeat(32)}.mp4`, durationSec: 5 });
    expect((await mk(a, { media: [image(pic), v('c')] })).status).toBe(400);
    expect((await mk(a, { media: [v('c'), v('d')] })).status).toBe(400);
    expect((await mk(a, { media: [image(pic), image(pic)] })).status).toBe(400);
    expect((await mk(a, { media: [image(pic), image(pic2)] })).status).toBe(201);
  });

  it('refuses the whole post when even one picture belongs to somebody else', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const mine = await uploadImage(t, a);
    const theirs = await uploadImage(t, b);
    const res = await mk(a, { media: [image(mine), image(theirs)] });
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe('bad_media');
    // nothing was half-saved
    expect((await a.call('GET', `/v1/users/${a.id}/posts`)).json.items).toEqual([]);
  });

  it.skipIf(!hasFfmpeg)('shows a video with the size and length the server measured, not what the phone says', async () => {
    const a = await signUp(t);
    const up = await upload(t, a, 'video', makeVideo({ width: 72, height: 128, seconds: 2 }));
    expect(up.status).toBe(201);
    // The phone lies about the length and the size. The size is not even read from the request.
    const res = await mk(a, { text: 'A tall video', media: [{ type: 'video', url: up.json.url, durationSec: 999, width: 5000, height: 10 }] });
    expect(res.status).toBe(201);
    const expected = [{ type: 'video', url: up.json.url, durationSec: 2, width: 72, height: 128 }];
    expect(res.json.media).toEqual(expected);
    expect((await a.call('GET', `/v1/posts/${res.json.id}`)).json.media).toEqual(expected);
    const viewer = await signUp(t);
    expect((await viewer.call('GET', '/v1/feed')).json.items.find((x: { id: string }) => x.id === res.json.id).media).toEqual(expected);
  });

  it('a picture cannot be used as a video, or a video as a picture', async () => {
    const a = await signUp(t);
    const pic = await uploadImage(t, a);
    expect((await mk(a, { media: [{ type: 'video', url: pic }] })).status).toBe(422);
    expect((await mk(a, { media: [{ type: 'image', url: `/uploads/${'e'.repeat(32)}.mp4` }] })).status).toBe(422);
  });

  it('finds posts by the kind of media they hold', async () => {
    const a = await signUp(t);
    const viewer = await signUp(t);
    const two = (await mk(a, { text: 'two photos', media: [image(await uploadImage(t, a)), image(await uploadImage(t, a))] })).json.id;
    const words = (await mk(a, { text: 'no photos' })).json.id;
    // the photos tab of a profile lists posts that have at least one picture, once each
    expect(ids(await viewer.call('GET', `/v1/users/${a.id}/photos`))).toEqual([two]);
    expect(ids(await viewer.call('GET', `/v1/users/${a.id}/posts`))).toEqual([words, two]);
    expect(ids(await viewer.call('GET', '/v1/feed?media=video'))).not.toContain(two);
  });

  it('deleting a post makes its pictures disappear from every list', async () => {
    const a = await signUp(t);
    const post = (await mk(a, { media: [image(await uploadImage(t, a))] })).json.id;
    await a.call('DELETE', `/v1/posts/${post}`);
    expect((await a.call('GET', `/v1/users/${a.id}/photos`)).json.items).toEqual([]);
  });
});

describe('comments that branch', () => {
  async function thread() {
    const author = await signUp(t, { name: 'Post Author' });
    const ann = await signUp(t, { name: 'Ann' });
    const bob = await signUp(t, { name: 'Bob' });
    const post = (await mk(author, { text: 'What is your favourite Bangla song?' })).json;
    const c1 = (await ann.call('POST', `/v1/posts/${post.id}/replies`, { text: 'Top comment by Ann' })).json;
    return { author, ann, bob, post, c1 };
  }
  const reply = (p: Person, postId: string, text: string, parentId?: string) => p.call('POST', `/v1/posts/${postId}/replies`, { text, ...(parentId ? { parentId } : {}) });

  it('a comment under the post is at level 0 with no parent', async () => {
    const { c1 } = await thread();
    expect(c1).toMatchObject({ parentId: null, depth: 0 });
  });

  it('a reply to a comment, and a reply to that reply, go one level deeper each time', async () => {
    const { ann, bob, post, c1 } = await thread();
    const r1 = (await reply(bob, post.id, 'Bob answers Ann', c1.id)).json;
    expect(r1).toMatchObject({ parentId: c1.id, depth: 1 });
    const r2 = (await reply(ann, post.id, 'Ann answers Bob', r1.id)).json;
    expect(r2).toMatchObject({ parentId: r1.id, depth: 2 });
    const list = (await bob.call('GET', `/v1/posts/${post.id}/replies`)).json.items;
    expect(list).toHaveLength(3);
    expect(list.find((r: { id: string }) => r.id === r2.id)).toMatchObject({ parentId: r1.id, depth: 2 });
    expect((await ann.call('GET', `/v1/posts/${post.id}`)).json.replyCount).toBe(3); // replies count as comments
  });

  it('an answer to a last-level reply is placed next to it, not deeper', async () => {
    const { ann, bob, post, c1 } = await thread();
    const r1 = (await reply(bob, post.id, 'level one', c1.id)).json;
    const r2 = (await reply(ann, post.id, 'level two', r1.id)).json;
    const r3 = (await reply(bob, post.id, 'answer to level two', r2.id)).json;
    expect(r3).toMatchObject({ parentId: r1.id, depth: 2 }); // same parent as r2: a sibling
    const r4 = (await reply(ann, post.id, 'and again', r3.id)).json;
    expect(r4).toMatchObject({ parentId: r1.id, depth: 2 });
  });

  it('refuses a parent that is not on this post, does not exist, or belongs to somebody blocked', async () => {
    const { ann, bob, author, post, c1 } = await thread();
    const other = (await mk(author, { text: 'another post' })).json;
    expect((await reply(bob, other.id, 'wrong post', c1.id)).status).toBe(404);
    expect((await reply(bob, post.id, 'ghost', crypto.randomUUID())).status).toBe(404);
    expect((await reply(bob, post.id, 'not an id', 'nope' as string)).status).toBe(400);
    await bob.call('POST', `/v1/users/${ann.id}/block`);
    expect((await reply(bob, post.id, 'to a blocked person', c1.id)).status).toBe(404);
    expect((await reply(ann, post.id, 'from a blocked person', c1.id)).status).toBe(201); // Ann can still reply to her own comment
  });

  it('tells the person who wrote the comment, not the owner of the post', async () => {
    const { author, ann, bob, post, c1 } = await thread();
    const before = (await author.call('GET', '/v1/notifications')).json.items.length;
    await reply(bob, post.id, 'Hello Ann', c1.id);
    const annNotes = (await ann.call('GET', '/v1/notifications')).json.items;
    expect(annNotes[0]).toMatchObject({ type: 'reply', actor: { id: bob.id }, data: { toComment: 1 }, target: { type: 'post', id: post.id } });
    expect((await author.call('GET', '/v1/notifications')).json.items).toHaveLength(before); // the post owner heard nothing new
    await reply(ann, post.id, 'Talking to myself', c1.id);
    expect((await ann.call('GET', '/v1/notifications')).json.items).toHaveLength(annNotes.length); // not told about your own words
  });

  it('only a direct answer can be chosen as the solution of a question', async () => {
    const asker = await signUp(t);
    const helper = await signUp(t);
    const q = (await mk(asker, { kind: 'help', topic: 'papers', text: 'Where do I book AIMA?' })).json;
    const answer = (await reply(helper, q.id, 'Use the website')).json;
    const follow = (await reply(asker, q.id, 'Which website?', answer.id)).json;
    const nested = (await reply(helper, q.id, 'The official one', follow.id)).json;
    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: nested.id })).json.error.code).toBe('not_an_answer');
    expect((await asker.call('POST', `/v1/posts/${q.id}/solution`, { replyId: answer.id })).status).toBe(200);
  });

  it('hides replies when the comment above them is hidden from you', async () => {
    const { ann, bob, author, post, c1 } = await thread();
    await reply(bob, post.id, 'a branch under Ann', c1.id);
    expect((await author.call('GET', `/v1/posts/${post.id}/replies`)).json.items).toHaveLength(2);
    await author.call('POST', `/v1/users/${ann.id}/block`);
    // Ann's comment is gone for the author, and so is everything that hangs under it
    expect((await author.call('GET', `/v1/posts/${post.id}/replies`)).json.items).toEqual([]);
  });

  it('safety rules still apply to replies', async () => {
    const { bob, post, c1 } = await thread();
    expect((await reply(bob, post.id, 'send money to PT50 0002 0123 1234 5678 9015 4', c1.id)).status).toBe(422);
    expect((await reply(bob, post.id, '   ', c1.id)).status).toBe(400);
  });
});
