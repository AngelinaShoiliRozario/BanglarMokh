import type { Notification } from '@banglarmokh/contracts';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { notificationsApi, type Page } from '../endpoints';
import { countersKey } from './counters';

/** Must start with "notifications": friendship changes refresh every key that starts like this. */
export const notificationKeys = { list: ['notifications', 'list'] as const };

type Pages = InfiniteData<Page<Notification>>;

/**
 * Newest first. Checked again every 30 seconds while the screen is open.
 * The small bell list in the header passes `enabled = false` until it is opened, so nothing is fetched for nothing.
 */
export function useNotifications(enabled = true) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list,
    queryFn: ({ pageParam }) => notificationsApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: enabled ? 30_000 : false,
    enabled,
  });
}

function mapAll(old: Pages | undefined, change: (n: Notification) => Notification): Pages | undefined {
  return old && { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map(change) })) };
}

/** Marks everything as read. The list changes at once; the server confirms in the background. */
export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.readAll(),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: notificationKeys.list });
      const before = qc.getQueryData<Pages>(notificationKeys.list);
      qc.setQueryData<Pages>(notificationKeys.list, (old) => mapAll(old, (n) => ({ ...n, read: true })));
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(notificationKeys.list, ctx?.before),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: notificationKeys.list });
      void qc.invalidateQueries({ queryKey: countersKey });
    },
  });
}

/** Marks one notification as read (when the person opens it). Failure is not shown: it is not important. */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notificationsApi.read(id),
    onMutate: (id) => {
      qc.setQueryData<Pages>(notificationKeys.list, (old) => mapAll(old, (n) => (n.id === id ? { ...n, read: true } : n)));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: countersKey });
    },
  });
}
