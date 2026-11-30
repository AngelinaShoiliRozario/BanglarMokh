import type { Notification } from '@banglarmokh/contracts';
import type { NotificationRow, Repos } from '../../db/index.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';

export interface NotifyInput {
  userId: string;
  type: Notification['type'];
  actorId?: string | null;
  target?: { type: string; id: string } | null;
  data?: Record<string, string | number>;
}

/** Create a notification. Pass `tx.notifications` to do it inside a transaction. */
export async function notify(repo: Repos['notifications'], n: NotifyInput): Promise<void> {
  await repo.insert({
    id: newId(),
    userId: n.userId,
    type: n.type,
    actorId: n.actorId ?? null,
    targetType: n.target?.type ?? null,
    targetId: n.target?.id ?? null,
    data: JSON.stringify(n.data ?? {}),
    createdAt: nowIso(),
  });
}

export function toNotificationDto(r: NotificationRow): Notification {
  let data: Notification['data'] = {};
  try {
    data = JSON.parse(r.data) as Notification['data'];
  } catch {
    data = {};
  }
  return {
    id: r.id,
    type: r.type as Notification['type'],
    actor: r.actorId ? { id: r.actorId, name: r.actorName ?? '', avatarUrl: r.actorAvatarUrl, city: r.actorCity } : null,
    target: r.targetType && r.targetId ? { type: r.targetType, id: r.targetId } : null,
    data,
    read: r.readAt !== null,
    createdAt: r.createdAt,
  };
}
