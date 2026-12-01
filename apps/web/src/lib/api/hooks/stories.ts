import type { CreateStoryBody } from '@banglarmokh/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storiesApi } from '../endpoints';

export const storyKeys = {
  rail: ['stories', 'rail'] as const,
  by: (userId: string) => ['stories', 'by', userId] as const,
};

export function useStoryRail() {
  return useQuery({ queryKey: storyKeys.rail, queryFn: () => storiesApi.rail(), refetchInterval: 60_000 });
}

export function useUserStories(userId: string | undefined) {
  return useQuery({ queryKey: storyKeys.by(userId ?? ''), queryFn: () => storiesApi.byAuthor(userId ?? ''), enabled: !!userId });
}

export function useCreateStory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateStoryBody) => storiesApi.create(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['stories'] }),
  });
}

export function useDeleteStory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => storiesApi.remove(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['stories'] }),
  });
}

type StoryList = Awaited<ReturnType<typeof storiesApi.byAuthor>>;

/** Like or unlike one story. The heart changes at once and goes back if the server says no. */
export function useToggleStoryLike(authorId: string) {
  const qc = useQueryClient();
  const key = storyKeys.by(authorId);
  return useMutation({
    mutationFn: ({ id, liked }: { id: string; liked: boolean }) => (liked ? storiesApi.unlike(id) : storiesApi.like(id)),
    onMutate: async ({ id, liked }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<StoryList>(key);
      if (before) {
        qc.setQueryData<StoryList>(key, {
          ...before,
          items: before.items.map((s) => (s.id === id ? { ...s, viewer: { ...s.viewer, liked: !liked } } : s)),
        });
      }
      return { before };
    },
    onError: (_error, _vars, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before);
    },
  });
}

/** Tells the server that a story was seen (only for stories of other people). Fire and forget. */
export function useMarkStorySeen() {
  return useMutation({ mutationFn: (id: string) => storiesApi.view(id) });
}
