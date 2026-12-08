import type { CreatePostBody, Media, Post, Reply } from '@banglarmokh/contracts';
import { maxReplyDepth } from '@banglarmokh/contracts/constants';
import type { PostMediaRow, PostRow, ReplyRow } from '../../db/index.js';
import { forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { containsSensitiveNumber } from '../../lib/sensitive.js';
import { snippet } from '../../lib/text.js';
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
    const [liked, saved, following, solved, media] = await Promise.all([
      db.reactions.among(viewerId, 'post_like', ids),
      db.reactions.among(viewerId, 'post_save', ids),
      db.reactions.among(viewerId, 'follow', authorIds),
      db.replies.byIds(solvedIds),
      db.posts.mediaOf(ids),
    ]);
    const solvedById = new Map(solved.map((r) => [r.id, r]));
    return rows.map((r) => {
      const sr = r.solvedReplyId ? solvedById.get(r.solvedReplyId) : undefined;
      return {
        id: r.id,
        kind: r.kind as Post['kind'],
        text: r.text,
        topic: (r.topic as Post['topic']) ?? null,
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
    // Friends-only posts are semi-private. Everything else is seen by strangers, so no bank or card numbers.
    if (body.audience !== 'friends' && containsSensitiveNumber(body.text)) throw unprocessable('sensitive_data', SENSITIVE_MSG);
    const media = body.media ?? [];
    // Every picture must be a file this person uploaded. (The body schema already limits the count and the mix.)
    await assertOwnedMedia(deps, userId, media.map((m) => ({ url: m.url, as: m.type })));
    // The size of each picture comes from our own upload record, never from the person's request.
    const sizes = await db.uploads.sizesOf(userId, media.map((m) => m.url));

    const id = newId();
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.posts.insert({
        id,
        authorId: userId,
        kind: body.kind,
        text: body.text,
        topic: body.topic ?? null,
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

  async function hydrateReplies(rows: ReplyRow[], solvedReplyId: string | null, viewerId: string): Promise<Reply[]> {
    const helpful = await db.reactions.among(viewerId, 'reply_helpful', rows.map((r) => r.id));
    const list: Reply[] = rows.map((r) => ({
      id: r.id,
      postId: r.postId,
      author: brief({ id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatarUrl, city: r.authorCity }),
      text: r.text,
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
    return hydrateReplies(withoutOrphans(rows), post.solvedReplyId, userId);
  }

  /**
   * Write a comment under a post, or a reply to another comment (`parentId`).
   * Replies can go two levels deep. Someone who answers a comment that is already at the last level is placed
   * right next to it (same parent), so a long chat never turns into a staircase that is too narrow to read.
   */
  async function createReply(userId: string, postId: string, text: string, parentId?: string): Promise<Reply> {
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

    const id = newId();
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.replies.insert({ id, postId, authorId: userId, text, helpfulCount: 0, status: 'visible', parentId: placedUnder, depth, createdAt: now, deletedAt: null });
      await tx.posts.adjustReplies(postId, 1);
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

  return { hydrate, hydrateOne, getVisible, create, toggleLike, toggleSave, addView, remove, listReplies, createReply, toggleHelpful, markSolution };
}
