import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import type { CreatePostBody, Post, Reply, SearchTopResult } from '@banglarmokh/contracts';
import type { MentionPlace } from '@banglarmokh/contracts/mentions';
import { postsApi, usersApi, type FeedFilter, type Items, type Page } from '../endpoints';

export type FeedKey = Omit<FeedFilter, 'cursor' | 'limit'>;

export const postKeys = {
  feed: (f: FeedKey) => ['feed', f] as const,
  detail: (id: string) => ['post', id] as const,
  replies: (id: string) => ['replies', id] as const,
};

/** Every list that can contain a post card. When a post changes, all of them are updated together. */
const LIST_KEYS = ['feed', 'user-posts', 'user-photos', 'group-posts', 'search-posts'] as const;

/** The "Top" tab of Search also lists a few posts; they are kept in step with the other lists. */
function mapTopPosts(qc: QueryClient, fn: (posts: Post[]) => Post[]): void {
  qc.setQueriesData<SearchTopResult>({ queryKey: ['search-top'] }, (old) => (old ? { ...old, posts: fn(old.posts) } : old));
}

type PostPages = InfiniteData<Page<Post>>;

export function flatPosts(data: PostPages | undefined): Post[] {
  return data ? data.pages.flatMap((p) => p.items) : [];
}

/** Changes one post everywhere it is shown (feed, profile, group, detail) without asking the server again. */
export function patchPost(qc: QueryClient, id: string, fn: (p: Post) => Post): void {
  for (const key of LIST_KEYS) {
    qc.setQueriesData<PostPages>({ queryKey: [key] }, (old) =>
      old ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map((p) => (p.id === id ? fn(p) : p)) })) } : old,
    );
  }
  mapTopPosts(qc, (posts) => posts.map((p) => (p.id === id ? fn(p) : p)));
  qc.setQueryData<Post>(postKeys.detail(id), (old) => (old ? fn(old) : old));
}

/** Same as patchPost, for every post written by one person (used by Follow). */
export function patchPostsBy(qc: QueryClient, authorId: string, fn: (p: Post) => Post): void {
  const apply = (p: Post) => (p.author.id === authorId ? fn(p) : p);
  for (const key of LIST_KEYS) {
    qc.setQueriesData<PostPages>({ queryKey: [key] }, (old) =>
      old ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map(apply) })) } : old,
    );
  }
  mapTopPosts(qc, (posts) => posts.map(apply));
  qc.setQueriesData<Post>({ queryKey: ['post'] }, (old) => (old ? apply(old) : old));
}

export function removePostFromCaches(qc: QueryClient, id: string): void {
  for (const key of LIST_KEYS) {
    qc.setQueriesData<PostPages>({ queryKey: [key] }, (old) =>
      old ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.filter((p) => p.id !== id) })) } : old,
    );
  }
  mapTopPosts(qc, (posts) => posts.filter((p) => p.id !== id));
  qc.removeQueries({ queryKey: postKeys.detail(id) });
}

export function useFeed(filter: FeedKey = {}) {
  return useInfiniteQuery({
    queryKey: postKeys.feed(filter),
    queryFn: ({ pageParam }) => postsApi.feed({ ...filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function usePost(id: string | undefined) {
  return useQuery({ queryKey: postKeys.detail(id ?? ''), queryFn: () => postsApi.get(id ?? ''), enabled: !!id });
}

export function useReplies(id: string | undefined) {
  return useQuery({ queryKey: postKeys.replies(id ?? ''), queryFn: () => postsApi.replies(id ?? ''), enabled: !!id });
}

/** Like / unlike. The heart changes at once; if the server says no, it changes back. */
export function useToggleLike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, liked }: { id: string; liked: boolean }) => (liked ? postsApi.unlike(id) : postsApi.like(id)),
    onMutate: ({ id, liked }) => {
      patchPost(qc, id, (p) => ({ ...p, likeCount: Math.max(0, p.likeCount + (liked ? -1 : 1)), viewer: { ...p.viewer, liked: !liked } }));
    },
    onError: (_e, { id, liked }) => {
      patchPost(qc, id, (p) => ({ ...p, likeCount: Math.max(0, p.likeCount + (liked ? 1 : -1)), viewer: { ...p.viewer, liked } }));
    },
    onSuccess: (res, { id }) => {
      patchPost(qc, id, (p) => ({ ...p, likeCount: res.likeCount, viewer: { ...p.viewer, liked: res.liked } }));
    },
  });
}

export function useToggleSave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) => (saved ? postsApi.unsave(id) : postsApi.save(id)),
    onMutate: ({ id, saved }) => patchPost(qc, id, (p) => ({ ...p, viewer: { ...p.viewer, saved: !saved } })),
    onError: (_e, { id, saved }) => patchPost(qc, id, (p) => ({ ...p, viewer: { ...p.viewer, saved } })),
  });
}

export function useToggleFollow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, following }: { userId: string; following: boolean }) => (following ? usersApi.unfollow(userId) : usersApi.follow(userId)),
    onMutate: ({ userId, following }) => patchPostsBy(qc, userId, (p) => ({ ...p, viewer: { ...p.viewer, following: !following } })),
    onError: (_e, { userId, following }) => patchPostsBy(qc, userId, (p) => ({ ...p, viewer: { ...p.viewer, following } })),
  });
}

export function useCreatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePostBody) => postsApi.create(body),
    onSuccess: (post) => {
      qc.setQueryData(postKeys.detail(post.id), post);
      void qc.invalidateQueries({ queryKey: ['feed'] });
      void qc.invalidateQueries({ queryKey: ['user-posts'] });
      void qc.invalidateQueries({ queryKey: ['group-posts'] });
      // A new post can carry tags: search results, counts and the tag lists are out of date now.
      for (const key of ['search-posts', 'search-top', 'search-count', 'tag-suggest', 'tag-trending']) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => postsApi.remove(id),
    onSuccess: (_r, id) => removePostFromCaches(qc, id),
  });
}

export function useCreateReply(postId: string) {
  const qc = useQueryClient();
  return useMutation({
    // Without mentions the call is exactly the old one, so nothing extra travels to the server.
    mutationFn: ({ text, parentId, mentions }: { text: string; parentId?: string; mentions?: readonly MentionPlace[] }) =>
      mentions && mentions.length > 0 ? postsApi.reply(postId, text, parentId, mentions) : postsApi.reply(postId, text, parentId),
    onSuccess: (reply) => {
      qc.setQueryData<Items<Reply>>(postKeys.replies(postId), (old) => ({ items: [...(old?.items ?? []), reply] }));
      patchPost(qc, postId, (p) => ({ ...p, replyCount: p.replyCount + 1 }));
    },
  });
}

/**
 * The people the writer can mention while typing "@...": one request per word typed (the screen waits a moment first),
 * and the answer is kept for a short time, so going back and forth over the same letters does not ask the server again.
 * It is only asked while the list is open (`enabled`), and the list of the last letters stays on screen while the next one loads.
 */
export function useMentionSuggestions(postId: string, query: string, enabled: boolean) {
  return useQuery({
    queryKey: ['mention-suggestions', postId, query.toLowerCase()],
    queryFn: ({ signal }) => postsApi.mentionSuggestions(postId, query, signal),
    enabled,
    staleTime: 30_000,
    gcTime: 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useToggleHelpful(postId: string) {
  const qc = useQueryClient();
  const patch = (replyId: string, fn: (r: Reply) => Reply) =>
    qc.setQueryData<Items<Reply>>(postKeys.replies(postId), (old) => (old ? { items: old.items.map((r) => (r.id === replyId ? fn(r) : r)) } : old));
  return useMutation({
    mutationFn: ({ replyId, helpful }: { replyId: string; helpful: boolean }) => (helpful ? postsApi.unhelpful(replyId) : postsApi.helpful(replyId)),
    onMutate: ({ replyId, helpful }) => patch(replyId, (r) => ({ ...r, viewerHelpful: !helpful, helpfulCount: Math.max(0, r.helpfulCount + (helpful ? -1 : 1)) })),
    onError: (_e, { replyId, helpful }) => patch(replyId, (r) => ({ ...r, viewerHelpful: helpful, helpfulCount: Math.max(0, r.helpfulCount + (helpful ? 1 : -1)) })),
    onSuccess: (res, { replyId }) => patch(replyId, (r) => ({ ...r, viewerHelpful: res.helpful, helpfulCount: res.helpfulCount })),
  });
}

export function useMarkSolution(postId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reply: Reply) => postsApi.markSolution(postId, reply.id).then(() => reply),
    onSuccess: (reply) => {
      qc.setQueryData<Items<Reply>>(postKeys.replies(postId), (old) => (old ? { items: old.items.map((r) => ({ ...r, isSolution: r.id === reply.id })) } : old));
      patchPost(qc, postId, (p) => ({ ...p, solved: true, solution: { id: reply.id, text: reply.text, author: reply.author } }));
    },
  });
}
