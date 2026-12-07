import type { Reply } from '@banglarmokh/contracts';

/** Best answers first: the solution, then the most helpful, then the oldest. Plain comments stay oldest first. */
export function sortReplies(items: readonly Reply[], help: boolean): Reply[] {
  const byTime = (a: Reply, b: Reply) => a.createdAt.localeCompare(b.createdAt);
  if (!help) return [...items].sort(byTime);
  return [...items].sort((a, b) => Number(b.isSolution) - Number(a.isSolution) || b.helpfulCount - a.helpfulCount || byTime(a, b));
}

/** One comment and the replies that hang under it. */
export interface Thread {
  reply: Reply;
  children: Thread[];
}

/** Safety stop: the server never sends more than three levels, but a broken answer must not freeze the screen. */
const MAX_LEVELS = 6;

/**
 * Turns the flat list from the server into threads. Top-level comments are sorted as `sortReplies` says; the replies under
 * a comment always stay oldest first, because they read like a conversation. A reply whose parent is missing is left out.
 */
export function buildThreads(items: readonly Reply[], help: boolean): Thread[] {
  const byParent = new Map<string, Reply[]>();
  const roots: Reply[] = [];
  for (const r of items) {
    if (!r.parentId) roots.push(r);
    else byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
  }
  const build = (reply: Reply, level: number): Thread => ({
    reply,
    children: level >= MAX_LEVELS ? [] : sortReplies(byParent.get(reply.id) ?? [], false).map((child) => build(child, level + 1)),
  });
  return sortReplies(roots, help).map((r) => build(r, 0));
}

/** How many replies hang under this comment, at every level. */
export function replyCount(thread: Thread): number {
  return thread.children.reduce((sum, child) => sum + 1 + replyCount(child), 0);
}

/** The ids of a comment and of everything above it, so the thread that just got a reply can be opened. */
export function ancestorIds(items: readonly Reply[], id: string): string[] {
  const byId = new Map(items.map((r) => [r.id, r]));
  const out: string[] = [];
  let current = byId.get(id);
  for (let i = 0; current && i <= MAX_LEVELS; i += 1) {
    out.push(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return out;
}
