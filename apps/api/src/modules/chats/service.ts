import type {
  ChatDetail,
  Conversation,
  Message,
  SendMessageBody,
} from '@banglarmokh/contracts';
import { directKey, type ListRow, type MessageRow, type PreviewRow } from '../../db/index.js';
import { conflict, forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import type { Deps } from '../../types.js';
import { notify } from '../notifications/service.js';
import { assertOwnedMedia, brief, isOnline } from '../shared.js';

const MAX_GROUP_MEMBERS = 256;

export function createChatsService(deps: Deps) {
  const { db } = deps;

  async function requireMember(conversationId: string, userId: string) {
    const [c, m] = await Promise.all([db.chats.byId(conversationId), db.chats.membership(conversationId, userId)]);
    if (!c || !m) throw notFound('Chat not found'); // never reveal that a chat exists to a non-member
    return { c, m };
  }

  /** Friends only, and nobody blocked. Used before adding people to a group. */
  async function assertCanAdd(adderId: string, userIds: string[]): Promise<void> {
    const friendIds = new Set(await db.friends.friendIds(adderId));
    const hidden = new Set(await db.blocks.hiddenIds(adderId));
    for (const id of userIds) {
      if (!friendIds.has(id) || hidden.has(id)) throw forbidden('You can only add your friends', 'friends_only');
    }
  }

  /* ---------- list ---------- */

  async function list(userId: string, filter: 'all' | 'unread' | 'groups', q?: string): Promise<Conversation[]> {
    const rows = await db.chats.listForUser(userId);
    const [previews, counts] = await Promise.all([
      db.chats.previews(rows.map((r) => r.id), userId),
      db.chats.memberCounts(rows.map((r) => r.id)),
    ]);
    let out = rows.map((r) => toConversation(r, previews, counts.get(r.id) ?? 0));
    if (filter === 'unread') out = out.filter((c) => c.unreadCount > 0);
    if (filter === 'groups') out = out.filter((c) => c.kind === 'group');
    if (q) {
      const needle = q.toLowerCase();
      out = out.filter((c) => c.title.toLowerCase().includes(needle));
    }
    return out;
  }

  function toConversation(r: ListRow, previews: PreviewRow[], memberCount: number): Conversation {
    const others = previews.filter((p) => p.conversationId === r.id).map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl, city: p.city }));
    const peerRow = r.kind === 'direct' ? previews.find((p) => p.conversationId === r.id) : undefined;
    return {
      id: r.id,
      kind: r.kind as 'direct' | 'group',
      title: r.kind === 'direct' ? (peerRow?.name ?? 'Deleted user') : (r.title ?? ''),
      photoUrl: r.kind === 'direct' ? (peerRow?.avatarUrl ?? null) : r.photoUrl,
      preview: others.map(brief),
      peer: peerRow ? brief({ id: peerRow.id, name: peerRow.name, avatarUrl: peerRow.avatarUrl, city: peerRow.city }) : null,
      peerOnline: peerRow ? isOnline(peerRow.lastSeenAt) : false,
      memberCount,
      lastMessage:
        r.lmType && r.lmSenderId && r.lmCreatedAt
          ? { type: r.lmType as Message['type'], text: r.lmText, senderId: r.lmSenderId, senderName: r.lmSenderName ?? '', createdAt: r.lmCreatedAt }
          : null,
      unreadCount: Number(r.unreadCount),
      muted: r.muted === 1,
      context: r.context === 'marketplace' ? 'marketplace' : null,
      updatedAt: r.lastMessageAt ?? r.createdAt,
    };
  }

  async function conversationFor(userId: string, id: string): Promise<Conversation> {
    const all = await db.chats.listForUser(userId);
    const row = all.find((r) => r.id === id);
    if (!row) throw notFound('Chat not found');
    const [previews, counts] = await Promise.all([db.chats.previews([id], userId), db.chats.memberCounts([id])]);
    return toConversation(row, previews, counts.get(id) ?? 0);
  }

  async function detail(userId: string, id: string): Promise<ChatDetail> {
    const { c, m } = await requireMember(id, userId);
    const [base, members, creator] = await Promise.all([
      conversationFor(userId, id),
      db.chats.members(id),
      c.createdBy ? db.users.byId(c.createdBy) : Promise.resolve(undefined),
    ]);
    return {
      ...base,
      members: members.map((x) => ({ user: brief({ id: x.userId, name: x.name, avatarUrl: x.avatarUrl, city: x.city }), role: x.role as 'admin' | 'member' })),
      adminsOnlyEdit: c.adminsOnlyEdit === 1,
      createdBy: creator ? brief(creator) : null,
      viewerRole: m.role as 'admin' | 'member',
    };
  }

  /* ---------- create ---------- */

  async function openDirect(userId: string, otherId: string): Promise<Conversation> {
    if (otherId === userId) throw unprocessable('self_chat', 'You cannot message yourself');
    const other = await db.users.byId(otherId);
    if (!other || other.status !== 'active' || (await db.blocks.between(userId, otherId))) throw notFound('Person not found');
    // Only friends can message each other. This stops strangers from sending scam offers.
    if (!(await db.friends.areFriends(userId, otherId))) throw forbidden('Become friends first, then you can message', 'friends_only');

    const key = directKey(userId, otherId);
    let conv = await db.chats.byDirectKey(key);
    if (!conv) {
      const id = newId();
      const now = nowIso();
      try {
        await db.transaction(async (tx) => {
          await tx.chats.insertConversation({
            id, kind: 'direct', title: null, photoUrl: null, createdBy: userId, directKey: key,
            adminsOnlyEdit: 0, lastMessageId: null, lastMessageAt: null, createdAt: now,
          });
          await tx.chats.addMembers([
            { conversationId: id, userId, role: 'member', joinedAt: now },
            { conversationId: id, userId: otherId, role: 'member', joinedAt: now },
          ]);
        });
      } catch (e) {
        // Both people opened the chat at the same moment: use the one that won.
        conv = await db.chats.byDirectKey(key);
        if (!conv) throw e;
      }
      conv = conv ?? (await db.chats.byDirectKey(key));
    }
    return conversationFor(userId, conv!.id);
  }

  /**
   * Open a chat that starts from a job or a service (the person tapped "Message", or an employer answers someone who applied).
   * The CALLER must first check that the listing is real and that the two people have a reason to talk.
   * Strangers cannot cold-message each other: this is only reachable through those checked routes.
   * These chats are marked `marketplace`, so the app can show "Never pay money to get a job".
   */
  async function openMarketplace(userId: string, otherId: string): Promise<Conversation> {
    if (otherId === userId) throw unprocessable('self_chat', 'You cannot message yourself');
    const other = await db.users.byId(otherId);
    if (!other || other.status !== 'active' || (await db.blocks.between(userId, otherId))) throw notFound('Person not found');

    const key = directKey(userId, otherId);
    let conv = await db.chats.byDirectKey(key);
    if (!conv) {
      const id = newId();
      const now = nowIso();
      try {
        await db.transaction(async (tx) => {
          await tx.chats.insertConversation({
            id, kind: 'direct', title: null, photoUrl: null, createdBy: userId, directKey: key, context: 'marketplace',
            adminsOnlyEdit: 0, lastMessageId: null, lastMessageAt: null, createdAt: now,
          });
          await tx.chats.addMembers([
            { conversationId: id, userId, role: 'member', joinedAt: now },
            { conversationId: id, userId: otherId, role: 'member', joinedAt: now },
          ]);
        });
      } catch (e) {
        conv = await db.chats.byDirectKey(key); // both people opened it at the same moment
        if (!conv) throw e;
      }
      conv = conv ?? (await db.chats.byDirectKey(key));
    } else if (conv.context === null && !(await db.friends.areFriends(userId, otherId))) {
      // They were friends once and have a plain chat. Mark it, so the safety warning shows and the chat works again.
      await db.chats.setContext(conv.id, 'marketplace');
    }
    return conversationFor(userId, conv!.id);
  }

  async function createGroup(userId: string, input: { name: string; memberIds: string[]; photoUrl?: string }): Promise<Conversation> {
    const memberIds = [...new Set(input.memberIds)].filter((id) => id !== userId);
    if (memberIds.length < 2) throw unprocessable('too_few_members', 'Choose at least 2 friends');
    await assertCanAdd(userId, memberIds);
    await assertOwnedMedia(deps, userId, [{ url: input.photoUrl, as: 'image' }]);
    const me = await db.users.byId(userId);

    const id = newId();
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.chats.insertConversation({
        id, kind: 'group', title: input.name, photoUrl: input.photoUrl ?? null, createdBy: userId, directKey: null,
        adminsOnlyEdit: 1, lastMessageId: null, lastMessageAt: null, createdAt: now,
      });
      await tx.chats.addMembers([
        { conversationId: id, userId, role: 'admin', joinedAt: now },
        ...memberIds.map((m) => ({ conversationId: id, userId: m, role: 'member' as const, joinedAt: now })),
      ]);
      await tx.chats.insertMessage({
        id: newId(), conversationId: id, senderId: userId, type: 'system', text: 'created', mediaUrl: null,
        durationSec: null, postId: null, createdAt: now, deletedAt: null,
      });
      for (const m of memberIds) {
        await notify(tx.notifications, {
          userId: m, type: 'group_added', actorId: userId,
          target: { type: 'chat', id }, data: { groupName: input.name },
        });
      }
    });
    void me;
    return conversationFor(userId, id);
  }

  /* ---------- settings and members ---------- */

  async function requireGroup(userId: string, id: string) {
    const { c, m } = await requireMember(id, userId);
    if (c.kind !== 'group') throw unprocessable('not_a_group', 'This is not a group chat');
    return { c, m, isAdmin: m.role === 'admin' };
  }

  async function update(userId: string, id: string, patch: { name?: string; photoUrl?: string | null; adminsOnlyEdit?: boolean }): Promise<ChatDetail> {
    const { c, isAdmin } = await requireGroup(userId, id);
    if (patch.adminsOnlyEdit !== undefined && !isAdmin) throw forbidden('Only admins can change this setting');
    if ((patch.name !== undefined || patch.photoUrl !== undefined) && c.adminsOnlyEdit === 1 && !isAdmin) {
      throw forbidden('Only admins can edit the name and photo');
    }
    if (patch.photoUrl) await assertOwnedMedia(deps, userId, [{ url: patch.photoUrl, as: 'image' }]);
    await db.chats.updateConversation(id, {
      ...(patch.name !== undefined ? { title: patch.name } : {}),
      ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
      ...(patch.adminsOnlyEdit !== undefined ? { adminsOnlyEdit: patch.adminsOnlyEdit ? 1 : 0 } : {}),
    });
    return detail(userId, id);
  }

  async function addMembers(userId: string, id: string, userIds: string[]): Promise<ChatDetail> {
    const { c, isAdmin } = await requireGroup(userId, id);
    if (c.adminsOnlyEdit === 1 && !isAdmin) throw forbidden('Only admins can add people');
    const existing = new Set((await db.chats.members(id)).map((m) => m.userId));
    const fresh = [...new Set(userIds)].filter((u) => !existing.has(u));
    if (existing.size + fresh.length > MAX_GROUP_MEMBERS) throw unprocessable('group_full', 'This group is full');
    await assertCanAdd(userId, fresh);
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.chats.addMembers(fresh.map((u) => ({ conversationId: id, userId: u, role: 'member' as const, joinedAt: now })));
      for (const u of fresh) {
        const added = await tx.users.byId(u);
        await tx.chats.insertMessage({
          id: newId(), conversationId: id, senderId: userId, type: 'system', text: `added:${added?.name ?? ''}`, mediaUrl: null,
          durationSec: null, postId: null, createdAt: now, deletedAt: null,
        });
        await notify(tx.notifications, { userId: u, type: 'group_added', actorId: userId, target: { type: 'chat', id }, data: { groupName: c.title ?? '' } });
      }
    });
    return detail(userId, id);
  }

  /** An admin can remove anyone. Anyone can leave. If the last admin leaves, the longest member becomes admin. */
  async function removeMember(userId: string, id: string, targetId: string): Promise<void> {
    const { isAdmin } = await requireGroup(userId, id);
    if (targetId !== userId && !isAdmin) throw forbidden('Only admins can remove people');
    const target = await db.chats.membership(id, targetId);
    if (!target) throw notFound('Member not found');
    const targetUser = await db.users.byId(targetId);
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.chats.removeMember(id, targetId);
      await tx.chats.insertMessage({
        id: newId(), conversationId: id, senderId: userId, type: 'system',
        text: targetId === userId ? 'left' : `removed:${targetUser?.name ?? ''}`, mediaUrl: null,
        durationSec: null, postId: null, createdAt: now, deletedAt: null,
      });
      const left = await tx.chats.members(id);
      if (left.length > 0 && !left.some((m) => m.role === 'admin')) await tx.chats.setRole(id, left[0]!.userId, 'admin');
    });
  }

  async function makeAdmin(userId: string, id: string, targetId: string): Promise<void> {
    const { isAdmin } = await requireGroup(userId, id);
    if (!isAdmin) throw forbidden('Only admins can make someone an admin');
    if (!(await db.chats.membership(id, targetId))) throw notFound('Member not found');
    await db.chats.setRole(id, targetId, 'admin');
  }

  async function setMuted(userId: string, id: string, muted: boolean): Promise<void> {
    await requireMember(id, userId);
    await db.chats.setMuted(id, userId, muted);
  }

  /* ---------- messages ---------- */

  async function toMessages(rows: MessageRow[], viewerId: string, conversationId: string): Promise<Message[]> {
    const postIds = [...new Set(rows.filter((r) => r.type === 'post' && r.postId).map((r) => r.postId!))];
    const [posts, markers] = await Promise.all([db.posts.byIdsBasic(postIds), db.chats.readMarkers(conversationId)]);
    const postById = new Map(posts.map((p) => [p.id, p]));
    return rows.map((r) => {
      const p = r.postId ? postById.get(r.postId) : undefined;
      const seenBy = r.senderId === viewerId ? markers.filter((m) => m.userId !== viewerId && m.lastReadMessageId !== null && m.lastReadMessageId >= r.id).length : 0;
      return {
        id: r.id,
        conversationId: r.conversationId,
        sender: brief({ id: r.senderId, name: r.senderName, avatarUrl: r.senderAvatarUrl, city: r.senderCity }),
        type: r.type as Message['type'],
        text: r.text,
        mediaUrl: r.mediaUrl,
        durationSec: r.durationSec,
        post: p ? { id: p.id, text: p.text, authorName: p.authorName, groupName: p.groupName, replyCount: p.replyCount } : null,
        seenBy,
        createdAt: r.createdAt,
      };
    });
  }

  async function messages(userId: string, id: string, q: { before?: string; after?: string; limit: number }): Promise<{ items: Message[]; hasMore: boolean }> {
    await requireMember(id, userId);
    const { rows, hasMore } = await db.chats.messages(id, q);
    return { items: await toMessages(rows, userId, id), hasMore };
  }

  async function send(userId: string, id: string, body: SendMessageBody): Promise<Message> {
    const { c } = await requireMember(id, userId);

    if (c.kind === 'direct') {
      const peer = (await db.chats.members(id)).find((m) => m.userId !== userId);
      if (!peer) throw forbidden('This chat has ended');
      const peerUser = await db.users.byId(peer.userId);
      if (!peerUser || peerUser.status !== 'active') throw forbidden('This person is not available', 'not_available');
      if (await db.blocks.between(userId, peer.userId)) throw forbidden('You cannot message this person', 'blocked');
      // Friends can always talk. Marketplace chats (opened from a job or service) are the one other way in.
      if (c.context !== 'marketplace' && !(await db.friends.areFriends(userId, peer.userId))) {
        throw forbidden('You are not friends any more', 'not_friends');
      }
    }

    await assertOwnedMedia(deps, userId, [
      { url: body.type === 'photo' ? body.mediaUrl : undefined, as: 'image' },
      { url: body.type === 'video' ? body.mediaUrl : undefined, as: 'video' },
      { url: body.type === 'voice' ? body.mediaUrl : undefined, as: 'audio' },
    ]);

    let sharedPostId: string | null = null;
    if (body.type === 'post') {
      const post = await db.posts.byIdVisible(body.postId!, userId);
      if (!post) throw notFound('Post not found');
      // Sharing must not leak private posts: only public posts, or your own posts, can travel through chat.
      if (post.audience !== 'public' && post.authorId !== userId) throw forbidden('This post cannot be shared', 'not_shareable');
      sharedPostId = post.id;
    }

    const msgId = newId();
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.chats.insertMessage({
        id: msgId, conversationId: id, senderId: userId, type: body.type,
        text: body.type === 'text' ? body.text! : null,
        mediaUrl: body.mediaUrl ?? null,
        durationSec: body.type === 'voice' ? (body.durationSec ?? null) : null,
        postId: sharedPostId, createdAt: now, deletedAt: null,
      });
      await tx.chats.setLastRead(id, userId, msgId);
      if (sharedPostId) await tx.posts.incShares(sharedPostId);
    });
    const row = await db.chats.messageRow(msgId);
    if (!row) throw conflict('send_failed', 'Message was not saved');
    return (await toMessages([row], userId, id))[0]!;
  }

  async function markRead(userId: string, id: string, messageId: string): Promise<void> {
    await requireMember(id, userId);
    const m = await db.chats.messageById(messageId);
    if (!m || m.conversationId !== id) throw notFound('Message not found');
    await db.chats.setLastRead(id, userId, messageId);
  }

  return { list, detail, openDirect, openMarketplace, createGroup, update, addMembers, removeMember, makeAdmin, setMuted, messages, send, markRead };
}
