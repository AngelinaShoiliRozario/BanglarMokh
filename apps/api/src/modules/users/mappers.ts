import type { Lang, Me, MentionAlerts, Relation, UserProfile, WorkVisibility } from '@banglarmokh/contracts';
import type { FeatureFlags } from '../../config.js';
import type { Database, UserRow } from '../../db/index.js';
import { openToWorkFor, parseLanguages, parseSkills, trustTicks } from '../profile/service.js';

/**
 * PRIVACY RULE (matches the promise on the profile-setup screen):
 * strangers see only name, photo and city. Friends and the person themself see the full profile.
 */
export async function buildProfile(db: Database, u: UserRow, viewerId: string, features: FeatureFlags): Promise<UserProfile> {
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
  // The work card follows its own switch (friends by default), so a person can let employers find them without opening the rest.
  const workVisible = full || u.workVisibility === 'everyone';
  const [friendCount, groupCount, blockedByViewer, openToWork, trust] = await Promise.all([
    full ? db.friends.count(u.id) : Promise.resolve(0),
    full ? db.groups.countJoined(u.id) : Promise.resolve(0),
    isSelf ? Promise.resolve(false) : db.blocks.blockedBy(viewerId, u.id),
    openToWorkFor(db, viewerId, u),
    trustTicks(db, u, features),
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
    trade: workVisible ? u.trade : null,
    skills: workVisible ? parseSkills(u.skills) : [],
    languages: workVisible ? parseLanguages(u.languages) : [],
    openToWork,
    trust,
    friendCount,
    groupCount,
    helpedCount: full ? u.helpedCount : 0,
    relation,
    blockedByViewer,
    requestId,
    createdAt: u.createdAt,
  };
}

export async function buildMe(db: Database, u: UserRow, features: FeatureFlags): Promise<Me> {
  const profile = await buildProfile(db, u, u.id, features);
  return { ...profile, uiLang: u.uiLang as Lang, mentionAlerts: u.mentionAlerts as MentionAlerts, onboarded: u.name.trim().length >= 2 && !!u.city, workVisibility: u.workVisibility as WorkVisibility };
}
