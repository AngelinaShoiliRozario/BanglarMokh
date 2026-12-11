import type { CreatePostBody, Media, Post, Reply, ReplyMention, UserBrief } from '@banglarmokh/contracts';
import { maxReplyDepth } from '@banglarmokh/contracts/constants';
import { isMentionAt, withoutOverlaps } from '@banglarmokh/contracts/mentions';
import { blockedTagsIn, checkTag, maxTags, tagPlaces } from '@banglarmokh/contracts/tags';
import type { PostMediaRow, PostRow, ReplyRow, UserRow } from '../../db/index.js';
import { forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { containsSensitiveNumber } from '../../lib/sensitive.js';
import { foldForSearch, likeSafe, normalizeName, snippet } from '../../lib/text.js';
import { nowIso } from '../../lib/time.js';
import type { Deps } from '../../types.js';
import { notify } from '../notifications/service.js';
import { assertOwnedMedia, brief } from '../shared.js';

const SENSITIVE_MSG = 'Please remove bank, card or passport numbers. Never share them in public.';
/** A post is hidden for review after this many different people report it. */
export const AUTO_HIDE_REPORTS = 3;

const toMedia = (m: PostMediaRow): Media => ({ type: m.type as Media['type'], url: m.url, durationSec: m.durationSec, width: m.width, height: m.height });

/**
 * Keep only comments whose whole chain of parents is still shown (a parent can be hidden, removed, or written by someone
 * you blocked). A reply under a missing comment would make no sense and could quote words you chose not to see.
 */
function withoutOrphans(rows: ReplyRow[]): ReplyRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ok = new Map<string, boolean>();
  const shown = (r: ReplyRow, guard = 0): boolean => {
    if (!r.parentId) return true;
    const known = ok.get(r.id);
    if (known !== undefined) return known;
    const parent = byId.get(r.parentId);
    const result = !!parent && guard < 10 && shown(parent, guard + 1);
    ok.set(r.id, result);
    return result;
  };
  return rows.filter((r) => shown(r));
}

export function createPostsService(deps: Deps) {
  const { db } = deps;

  /** Turn database rows into API posts. Uses a few batch queries, never one query per post. */
  async function hydrate(rows: PostRow[], viewerId: string): Promise<Post[]> {
    const ids = rows.map((r) => r.id);
    const authorIds = [...new Set(rows.map((r) => r.authorId))];
    const solvedIds = rows.map((r) => r.solvedReplyId).filter((x): x is string => !!x);
    const [liked, saved, following, solved, media, tags] = await Promise.all([
      db.reactions.among(viewerId, 'post_like', ids),
      db.reactions.among(viewerId, 'post_save', ids),
      db.reactions.among(viewerId, 'follow', authorIds),
      db.replies.byIds(solvedIds),
      db.posts.mediaOf(ids),
      db.tags.forPosts(ids),
    ]);
    const solvedById = new Map(solved.map((r) => [r.id, r]));
    return rows.map((r) => {
      const sr = r.solvedReplyId ? solvedById.get(r.solvedReplyId) : undefined;
      return {
        id: r.id,
        kind: r.kind as Post['kind'],
        text: r.text,
        topic: (r.topic as Post['topic']) ?? null,
        tags: tags.get(r.id) ?? [],
        audience: r.audience as Post['audience'],
        group: r.groupId && r.groupName ? { id: r.groupId, name: r.groupName } : null,
        city: r.city,
        author: brief({ id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatarUrl, city: r.authorCity }),
        media: (media.get(r.id) ?? []).map(toMedia),
        likeCount: r.likeCount,
        replyCount: r.replyCount,
        shareCount: r.shareCount,
        viewCount: r.viewCount,
        solved: !!r.solvedReplyId,
        solution: sr ? { id: sr.id, text: sr.text, author: brief({ id: sr.authorId, name: sr.authorName, avatarUrl: sr.authorAvatarUrl, city: sr.authorCity }) } : null,
        viewer: { liked: liked.has(r.id), saved: saved.has(r.id), following: following.has(r.authorId) },
        createdAt: r.createdAt,
      };
    });
  }

  async function hydrateOne(row: PostRow, viewerId: string): Promise<Post> {
    return (await hydrate([row], viewerId))[0]!;
  }

  async function getVisible(id: string, viewerId: string): Promise<PostRow> {
    const row = await db.posts.byIdVisible(id, viewerId);
    if (!row) throw notFound('Post not found');
    return row;
  }

  /**
   * Every tag of a new post, each once, in this order: the typed ones, the ones written in the text (#room), then the old topic.
   * The server decides here, with the same rule as the phone (contracts/tags.ts) plus the server's own list of blocked words.
   * A blocked word, or more than 5 tags, refuses the post with a clear reason.
   */
  function collectTags(body: CreatePostBody): Array<{ name: string; label: string }> {
    const extra = deps.config.tagBlocklist;
    const found: Array<{ name: string; label: string }> = [];
    const add = (t: { name: string; label: string }) => {
      if (!found.some((x) => x.name === t.name)) found.push(t);
    };
    for (const raw of body.tags ?? []) {
      const c = checkTag(raw, extra);
      if (!c.ok) throw unprocessable(c.reason === 'blocked' ? 'blocked_tag' : 'bad_tag', c.reason === 'blocked' ? 'This tag cannot be used' : 'This is not a usable tag');
      add(c);
    }
    const blockedInText = blockedTagsIn(body.text, extra);
    if (blockedInText.length > 0) throw unprocessable('blocked_tag', 'This tag cannot be used');
    for (const p of tagPlaces(body.text, extra)) add(p);
    if (body.topic) add({ name: body.topic, label: body.topic });
    if (found.length > maxTags) throw unprocessable('too_many_tags', 'A post can have up to 5 tags');
    return found;
  }

  async function create(userId: string, body: CreatePostBody): Promise<Post> {
    const me = await db.users.byId(userId);
    if (!me) throw notFound();

    let groupId: string | null = null;
    if (body.audience === 'group') {
      const g = await db.groups.byId(body.groupId!, userId);
      if (!g) throw notFound('Group not found');
      if (!g.joined) throw forbidden('Join this group first', 'not_member');
      groupId = g.id;
    }
    const tags = collectTags(body);
    // Friends-only posts are semi-private. Everything else is seen by strangers, so no bank or card numbers (a tag is public too).
    if (body.audience !== 'friends' && containsSensitiveNumber([body.text, ...tags.map((t) => t.label)].join(' '))) throw unprocessable('sensitive_data', SENSITIVE_MSG);
    const media = body.media ?? [];
    // Every picture must be a file this person uploaded. (The body schema already limits the count and the mix.)
    await assertOwnedMedia(deps, userId, media.map((m) => ({ url: m.url, as: m.type })));
    // The size of each picture comes from our own upload record, never from the person's request.
    const sizes = await db.uploads.sizesOf(userId, media.map((m) => m.url));

    const id = newId();
    const now = nowIso();
    await db.transaction(async (tx) => {
      // The tags are saved in the same step as the post: a post is never seen without them. A hidden tag cannot be used any more.
      const saved = await tx.tags.ensure(tags, now);
      if ([...saved.values()].some((t) => t.hidden)) throw unprocessable('blocked_tag', 'One of these tags cannot be used');
      await tx.posts.insert({
        id,
        authorId: userId,
        kind: body.kind,
        text: body.text,
        topic: body.topic ?? null,
        searchText: foldForSearch(body.text),
        audience: body.audience,
        groupId,
        city: me.city,
        likeCount: 0,
        replyCount: 0,
        shareCount: 0,
        viewCount: 0,
        solvedReplyId: null,
        solvedAt: null,
        status: 'visible',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      await tx.tags.attach(id, tags.map((t) => saved.get(t.name)!.id), now);
      await tx.posts.insertMedia(
        media.map((m, position) => ({
          postId: id,
          position,
          type: m.type,
          url: m.url,
          // The server measured pictures and videos when they were uploaded. For a video from before that, we fall back to the length the phone told us.
          durationSec: m.type === 'video' ? (sizes.get(m.url)?.durationSec ?? m.durationSec ?? null) : null,
          width: sizes.get(m.url)?.width ?? null,
          height: sizes.get(m.url)?.height ?? null,
        })),
      );
    });
    return hydrateOne(await getVisible(id, userId), userId);
  }

  async function toggleLike(userId: string, postId: string, on: boolean): Promise<{ liked: boolean; likeCount: number }> {
    await getVisible(postId, userId);
    await db.transaction(async (tx) => {
      if (on) {
        if (await tx.reactions.add(userId, 'post_like', postId, nowIso())) await tx.posts.adjustLikes(postId, 1);
      } else if (await tx.reactions.remove(userId, 'post_like', postId)) {
        await tx.posts.adjustLikes(postId, -1);
      }
    });
    const row = await db.posts.byIdRaw(postId);
    return { liked: on, likeCount: row?.likeCount ?? 0 };
  }

  async function toggleSave(userId: string, postId: string, on: boolean): Promise<{ saved: boolean }> {
    await getVisible(postId, userId);
    if (on) await db.reactions.add(userId, 'post_save', postId, nowIso());
    else await db.reactions.remove(userId, 'post_save', postId);
    return { saved: on };
  }

  /** Count each person once per post. */
  async function addView(userId: string, postId: string): Promise<void> {
    await getVisible(postId, userId);
    await db.transaction(async (tx) => {
      if (await tx.reactions.add(userId, 'post_view', postId, nowIso())) await tx.posts.incViews(postId);
    });
  }

  async function remove(userId: string, postId: string): Promise<void> {
    const post = await db.posts.byIdRaw(postId);
    if (!post || post.authorId !== userId) throw notFound('Post not found'); // do not reveal posts of others
    await db.posts.softDelete(postId, nowIso());
  }

  /* ---------- replies ---------- */

  /**
   * `hidden` are the people the viewer blocked or who blocked the viewer: a mention of such a person is shown as plain text,
   * not as a link (a person who left is skipped the same way, inside forReplies).
   */
  async function hydrateReplies(rows: ReplyRow[], solvedReplyId: string | null, viewerId: string, hidden: readonly string[] = []): Promise<Reply[]> {
    const ids = rows.map((r) => r.id);
    const [helpful, mentions] = await Promise.all([db.reactions.among(viewerId, 'reply_helpful', ids), db.mentions.forReplies(ids)]);
    const list: Reply[] = rows.map((r) => ({
      id: r.id,
      postId: r.postId,
      author: brief({ id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatarUrl, city: r.authorCity }),
      text: r.text,
      mentions: (mentions.get(r.id) ?? []).filter((m) => !hidden.includes(m.userId)).map((m) => ({ userId: m.userId, start: m.placeStart, length: m.placeLength })),
      helpfulCount: r.helpfulCount,
      viewerHelpful: helpful.has(r.id),
      isSolution: r.id === solvedReplyId,
      parentId: r.parentId,
      depth: r.depth,
      createdAt: r.createdAt,
    }));
    // Accepted answer first, then the most helpful, then the oldest.
    return list.sort((a, b) => Number(b.isSolution) - Number(a.isSolution) || b.helpfulCount - a.helpfulCount || a.createdAt.localeCompare(b.createdAt));
  }

  async function listReplies(userId: string, postId: string): Promise<Reply[]> {
    const post = await getVisible(postId, userId);
    const hidden = await db.blocks.hiddenIds(userId);
    const rows = await db.replies.listByPost(postId, hidden);
    return hydrateReplies(withoutOrphans(rows), post.solvedReplyId, userId, hidden);
  }

  /**
   * The mentions of a new comment that are TRUE. The list the phone sent is never trusted. A mention is kept only when
   *  - the person exists and is active, and is not the writer;
   *  - nobody blocked the other (in either direction);
   *  - the person may see this post (the one shared rule: public, friends-only, or a group they belong to);
   *  - the text at that place really is "@" and the person's name (and nothing else is glued to it);
   *  - it does not overlap another mention.
   * A mention that fails any check is simply dropped. The comment itself is still posted.
   */
  async function checkMentions(authorId: string, post: PostRow, text: string, requested: readonly ReplyMention[]): Promise<{ places: ReplyMention[]; people: Map<string, UserRow> }> {
    const people = new Map<string, UserRow>();
    const ids = [...new Set(requested.map((m) => m.userId))].filter((id) => id !== authorId);
    if (ids.length === 0) return { places: [], people };
    const [found, hidden] = await Promise.all([db.users.byIds(ids), db.blocks.hiddenIds(authorId)]);
    for (const u of found) {
      if (u.status !== 'active' || hidden.includes(u.id)) continue;
      if (!(await db.posts.byIdVisible(post.id, u.id))) continue;
      people.set(u.id, u);
    }
    const genuine = requested.filter((m) => {
      const u = people.get(m.userId);
      return !!u && isMentionAt(text, m, u.name);
    });
    return { places: withoutOverlaps(genuine), people };
  }

  /**
   * The people the @ list may offer: friends first, then people who already wrote in this post, then friends of friends.
   * Only the picture, name and city leave the server (see brief). A person who cannot see the post gets "not found".
   */
  async function mentionSuggestions(userId: string, postId: string, typed: string): Promise<UserBrief[]> {
    await getVisible(postId, userId);
    const rows = await db.mentions.suggest({ viewerId: userId, postId, prefix: likeSafe(normalizeName(typed)), limit: 8 });
    return rows.map(brief);
  }

  /**
   * Write a comment under a post, or a reply to another comment (`parentId`).
   * Replies can go two levels deep. Someone who answers a comment that is already at the last level is placed
   * right next to it (same parent), so a long chat never turns into a staircase that is too narrow to read.
   */
  async function createReply(userId: string, postId: string, text: string, parentId?: string, mentions: readonly ReplyMention[] = []): Promise<Reply> {
    const post = await getVisible(postId, userId);
    if (post.audience !== 'friends' && containsSensitiveNumber(text)) throw unprocessable('sensitive_data', SENSITIVE_MSG);

    let parent: ReplyRow | undefined;
    if (parentId) {
      parent = await db.replies.byId(parentId);
      // "Not found" for a comment on another post, a removed comment, or a comment by someone who blocked you or whom you blocked:
      // the answer never tells which of these it was.
      const hidden = parent ? await db.blocks.hiddenIds(userId) : [];
      if (!parent || parent.postId !== postId || hidden.includes(parent.authorId)) throw notFound('Comment not found');
    }
    const atLastLevel = !!parent && parent.depth >= maxReplyDepth;
    const placedUnder = parent ? (atLastLevel ? parent.parentId : parent.id) : null;
    const depth = parent ? Math.min(parent.depth + 1, maxReplyDepth) : 0;

    // Mentions: keep the true ones, and decide who gets an alert BEFORE the transaction (these are reads).
    // One person never gets two alerts for one comment: the person who already hears "someone replied" is not told again.
    const { places, people } = await checkMentions(userId, post, text, mentions);
    const alreadyTold = parent ? parent.authorId : post.authorId;
    const toAlert: string[] = [];
    for (const personId of new Set(places.map((m) => m.userId))) {
      const person = people.get(personId)!;
      if (personId === alreadyTold || person.mentionAlerts === 'off') continue;
      if (person.mentionAlerts === 'friends' && !(await db.friends.areFriends(userId, personId))) continue;
      toAlert.push(personId);
    }

    const id = newId();
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.replies.insert({ id, postId, authorId: userId, text, helpfulCount: 0, status: 'visible', parentId: placedUnder, depth, createdAt: now, deletedAt: null });
      await tx.posts.adjustReplies(postId, 1);
      await tx.mentions.insertMany(places.map((m) => ({ replyId: id, userId: m.userId, placeStart: m.start, placeLength: m.length })));
      for (const personId of toAlert) {
        await notify(tx.notifications, {
          userId: personId,
          type: 'mention',
          actorId: userId,
          target: { type: 'post', id: postId },
          // The words of a comment travel inside an alert only when the whole post is public. A friends-only or group
          // comment is never copied into an alert, because the alert could be read after the person left that group.
          data: post.audience === 'public' ? { snippet: snippet(text) } : {},
        });
      }
      if (parent) {
        // A reply to a comment tells the person who wrote that comment. The owner of the post is not told about every
        // branch of every thread, only about comments written directly under their post.
        if (parent.authorId !== userId) {
          await notify(tx.notifications, {
            userId: parent.authorId,
            type: 'reply',
            actorId: userId,
            target: { type: 'post', id: postId },
            data: { snippet: snippet(parent.text), toComment: 1 },
          });
        }
      } else if (post.authorId !== userId) {
        await notify(tx.notifications, {
          userId: post.authorId,
          type: post.kind === 'help' ? 'answer' : 'reply',
          actorId: userId,
          target: { type: 'post', id: postId },
          data: { snippet: snippet(post.text) },
        });
      }
    });
    const row = await db.replies.byId(id);
    return (await hydrateReplies([row!], post.solvedReplyId, userId))[0]!;
  }

  async function toggleHelpful(userId: string, replyId: string, on: boolean): Promise<{ helpful: boolean; helpfulCount: number }> {
    const reply = await db.replies.byId(replyId);
    if (!reply) throw notFound('Answer not found');
    await getVisible(reply.postId, userId);
    await db.transaction(async (tx) => {
      if (on) {
        if (await tx.reactions.add(userId, 'reply_helpful', replyId, nowIso())) await tx.replies.adjustHelpful(replyId, 1);
      } else if (await tx.reactions.remove(userId, 'reply_helpful', replyId)) {
        await tx.replies.adjustHelpful(replyId, -1);
      }
    });
    const fresh = await db.replies.byId(replyId);
    return { helpful: on, helpfulCount: fresh?.helpfulCount ?? 0 };
  }

  /** Only the person who asked can accept an answer, only once, and never their own answer. */
  async function markSolution(userId: string, postId: string, replyId: string): Promise<void> {
    const post = await getVisible(postId, userId);
    if (post.authorId !== userId) throw forbidden('Only the person who asked can choose the solution');
    if (post.kind !== 'help') throw unprocessable('not_a_question', 'Only questions can be marked as solved');
    const reply = await db.replies.byId(replyId);
    if (!reply || reply.postId !== postId) throw notFound('Answer not found');
    if (reply.depth > 0) throw unprocessable('not_an_answer', 'Choose an answer to the question, not a reply to another answer');
    if (reply.authorId === userId) throw unprocessable('own_answer', 'You cannot choose your own answer');
    const now = nowIso();
    const ok = await db.transaction(async (tx) => {
      if (!(await tx.posts.markSolved(postId, replyId, now))) return false;
      const helped = await tx.users.incHelped(reply.authorId);
      await notify(tx.notifications, {
        userId: reply.authorId,
        type: 'solution',
        actorId: userId,
        target: { type: 'post', id: postId },
        data: { snippet: snippet(post.text), count: helped },
      });
      return true;
    });
    if (!ok) throw unprocessable('already_solved', 'This question already has a solution');
  }

  return { hydrate, hydrateOne, getVisible, create, toggleLike, toggleSave, addView, remove, listReplies, createReply, mentionSuggestions, toggleHelpful, markSolution };
}
