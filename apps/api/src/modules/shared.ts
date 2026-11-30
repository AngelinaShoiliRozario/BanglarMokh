import type { UserBrief } from '@banglarmokh/contracts';
import type { Database } from '../db/index.js';
import { unprocessable } from '../lib/errors.js';
import { nowIso } from '../lib/time.js';
import type { Deps } from '../types.js';

export const brief = (u: { id: string; name: string; avatarUrl: string | null; city: string | null }): UserBrief => ({
  id: u.id,
  name: u.name,
  avatarUrl: u.avatarUrl,
  city: u.city,
});

/** "Active now" means seen in the last 3 minutes. */
export const isOnline = (lastSeenAt: string | null): boolean => !!lastSeenAt && Date.now() - Date.parse(lastSeenAt) < 3 * 60_000;

const IMAGE_EXT = ['webp', 'jpg', 'png'];
const VIDEO_EXT = ['mp4', 'webm'];
const AUDIO_EXT = ['m4a', 'ogg', 'webm'];
const extOf = (url: string) => url.slice(url.lastIndexOf('.') + 1);

/**
 * Every media URL a person sends must be a file THEY uploaded, of the right type.
 * This stops people from attaching other people's files or invented links.
 */
export async function assertOwnedMedia(
  deps: Deps,
  userId: string,
  items: Array<{ url: string | null | undefined; as: 'image' | 'video' | 'audio' }>,
): Promise<void> {
  const list = items.filter((i): i is { url: string; as: 'image' | 'video' | 'audio' } => !!i.url);
  if (list.length === 0) return;
  for (const i of list) {
    const ok = i.as === 'image' ? IMAGE_EXT : i.as === 'video' ? VIDEO_EXT : AUDIO_EXT;
    if (!ok.includes(extOf(i.url))) throw unprocessable('bad_media', 'This file type cannot be used here');
  }
  const owned = await deps.db.uploads.ownedBy(userId, list.map((i) => i.url));
  if (list.some((i) => !owned.has(i.url))) throw unprocessable('bad_media', 'That file was not uploaded by you');
}

/** Block someone: hide each other, end the friendship, cancel waiting requests. All or nothing. */
export async function blockUser(db: Database, blockerId: string, blockedId: string): Promise<void> {
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.blocks.add(blockerId, blockedId, now);
    await tx.friends.removeFriendship(blockerId, blockedId);
    await tx.friends.requests.cancelBetween(blockerId, blockedId, now);
  });
}
