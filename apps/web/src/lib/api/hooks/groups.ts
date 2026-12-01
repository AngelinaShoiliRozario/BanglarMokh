import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Group } from '@banglarmokh/contracts';
import { groupsApi, type Items } from '../endpoints';

export type GroupFilter = 'all' | 'mine' | 'city' | 'topic';

export const groupKeys = {
  list: (filter: GroupFilter, q: string) => ['groups', 'list', filter, q] as const,
  detail: (id: string) => ['groups', 'detail', id] as const,
  posts: (id: string) => ['group-posts', id] as const,
};

export function useGroups(filter: GroupFilter = 'all', q = '', enabled = true) {
  return useQuery({ queryKey: groupKeys.list(filter, q), queryFn: () => groupsApi.list(filter, q || undefined), enabled });
}

export function useGroup(id: string | undefined) {
  return useQuery({ queryKey: groupKeys.detail(id ?? ''), queryFn: () => groupsApi.get(id ?? ''), enabled: !!id });
}

export function useGroupPosts(id: string | undefined) {
  return useInfiniteQuery({
    queryKey: groupKeys.posts(id ?? ''),
    queryFn: ({ pageParam }) => groupsApi.posts(id ?? '', pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!id,
  });
}

/** Join or leave a community group. The "Join" button changes at once; every list shows the new state. */
export function useToggleGroup() {
  const qc = useQueryClient();
  const patch = (id: string, fn: (g: Group) => Group) => {
    qc.setQueriesData<Items<Group>>({ queryKey: ['groups', 'list'] }, (old) => (old ? { items: old.items.map((g) => (g.id === id ? fn(g) : g)) } : old));
    qc.setQueryData<Group>(groupKeys.detail(id), (old) => (old ? fn(old) : old));
  };
  return useMutation({
    mutationFn: ({ id, joined }: { id: string; joined: boolean }) => (joined ? groupsApi.leave(id) : groupsApi.join(id)),
    onMutate: ({ id, joined }) => patch(id, (g) => ({ ...g, joined: !joined, memberCount: Math.max(0, g.memberCount + (joined ? -1 : 1)) })),
    onError: (_e, { id, joined }) => patch(id, (g) => ({ ...g, joined, memberCount: Math.max(0, g.memberCount + (joined ? 1 : -1)) })),
    onSuccess: (group, { id }) => {
      patch(id, () => group);
      // Group posts are visible only to members, and the "mine" list changes.
      void qc.invalidateQueries({ queryKey: ['groups', 'list'] });
      void qc.invalidateQueries({ queryKey: ['feed'] });
      void qc.invalidateQueries({ queryKey: ['group-posts', id] });
    },
  });
}
