import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateMeBody } from '@banglarmokh/contracts';
import { useSession } from '@/lib/session';
import { meApi, usersApi } from '../endpoints';

export const userKeys = {
  profile: (id: string) => ['profile', id] as const,
  posts: (id: string) => ['user-posts', id] as const,
  photos: (id: string) => ['user-photos', id] as const,
  search: (q: string) => ['user-search', q] as const,
  blocks: ['blocks'] as const,
};

export function useProfile(id: string | undefined) {
  return useQuery({ queryKey: userKeys.profile(id ?? ''), queryFn: () => usersApi.profile(id ?? ''), enabled: !!id });
}

export function useUserPosts(id: string | undefined) {
  return useInfiniteQuery({
    queryKey: userKeys.posts(id ?? ''),
    queryFn: ({ pageParam }) => usersApi.posts(id ?? '', pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!id,
  });
}

export function useUserPhotos(id: string | undefined, enabled = true) {
  return useInfiniteQuery({
    queryKey: userKeys.photos(id ?? ''),
    queryFn: ({ pageParam }) => usersApi.photos(id ?? '', pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!id && enabled,
  });
}

/** People search. Needs at least 2 letters (the server also refuses shorter searches). */
export function useUserSearch(q: string) {
  const text = q.trim();
  return useQuery({
    queryKey: userKeys.search(text),
    queryFn: ({ signal }) => usersApi.search(text, signal),
    enabled: text.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useBlocks() {
  return useQuery({ queryKey: userKeys.blocks, queryFn: () => meApi.blocks() });
}

/** Block or unblock. Everything that could show this person is refreshed afterwards. */
export function useToggleBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, blocked }: { userId: string; blocked: boolean }) => (blocked ? usersApi.unblock(userId) : usersApi.block(userId)),
    onSuccess: () => {
      for (const key of ['profile', 'blocks', 'feed', 'user-posts', 'user-photos', 'friends', 'chats', 'stories', 'group-posts']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

/** Saves the person's own profile and keeps the logged-in copy in step. */
export function useUpdateMe() {
  const qc = useQueryClient();
  const setMe = useSession((s) => s.setMe);
  return useMutation({
    mutationFn: (body: UpdateMeBody) => meApi.update(body),
    onSuccess: (me) => {
      setMe(me);
      void qc.invalidateQueries({ queryKey: ['profile', me.id] });
    },
  });
}
