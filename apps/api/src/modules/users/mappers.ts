import type { Lang, Me, MentionAlerts, Relation, UserProfile } from '@banglarmokh/contracts';
import type { Database, UserRow } from '../../db/index.js';

/**
 * PRIVACY RULE (matches the promise on the profile-setup screen):
 * strangers see only name, photo and city. Friends and the person themself see the full profile.
 */
export async function buildProfile(db: Database, u: UserRow, viewerId: string): Promise<UserProfile> {
  const isSelf = u.id === viewerId;
  const isFriend = !isSelf && (await db.friends.areFriends(viewerId, u.id));
  let relation: Relation = isSelf ? 'self' : isFriend ? 'friends' : 'none';
  let requestId: string | null = null;
  if (!isSelf && !isFriend) {
    const pending = await db.friends.requests.pendingBetween(viewerId, u.id);
    if (pending) {
      relation = pending.fromId === viewerId ? 'request_sent' : 'request_received';
      requestId = pending.id;
    }
  }
  const full = isSelf || isFriend;
  const [friendCount, groupCount, blockedByViewer] = await Promise.all([
    full ? db.friends.count(u.id) : Promise.resolve(0),
    full ? db.groups.countJoined(u.id) : Promise.resolve(0),
    isSelf ? Promise.resolve(false) : db.blocks.blockedBy(viewerId, u.id),
  ]);
  return {
    id: u.id,
    name: u.name,
    avatarUrl: u.avatarUrl,
    city: u.city,
    nameBn: u.nameBn,
    bio: full ? u.bio : '',
    district: full ? u.district : null,
    area: full ? u.area : null,
    speaks: full ? u.speaks : null,
    coverUrl: full ? u.coverUrl : null,
    friendCount,
    groupCount,
    helpedCount: full ? u.helpedCount : 0,
    relation,
    blockedByViewer,
    requestId,
    createdAt: u.createdAt,
  };
}

export async function buildMe(db: Database, u: UserRow): Promise<Me> {
  const profile = await buildProfile(db, u, u.id);
  return { ...profile, uiLang: u.uiLang as Lang, mentionAlerts: u.mentionAlerts as MentionAlerts, onboarded: u.name.trim().length >= 2 && !!u.city };
}
