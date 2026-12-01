import type { Reply } from '@banglarmokh/contracts';

/** Best answers first: the solution, then the most helpful, then the oldest. Plain comments stay oldest first. */
export function sortReplies(items: readonly Reply[], help: boolean): Reply[] {
  const byTime = (a: Reply, b: Reply) => a.createdAt.localeCompare(b.createdAt);
  if (!help) return [...items].sort(byTime);
  return [...items].sort((a, b) => Number(b.isSolution) - Number(a.isSolution) || b.helpfulCount - a.helpfulCount || byTime(a, b));
}
