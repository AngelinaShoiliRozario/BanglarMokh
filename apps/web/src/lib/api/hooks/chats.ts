import type { ChatDetail, Conversation, Message, SendMessageBody } from '@banglarmokh/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { chatsApi, type Items } from '../endpoints';
import { countersKey } from './counters';

export const chatKeys = {
  list: (filter: string, q: string) => ['chats', filter, q] as const,
  detail: (id: string) => ['chat', id] as const,
  messages: (id: string) => ['messages', id] as const,
};

export type ChatFilter = 'all' | 'unread' | 'groups';

/** The chat list. Refreshes by itself every 15 seconds while the screen is open. */
export function useChatList(filter: ChatFilter = 'all', q = '') {
  return useQuery({
    queryKey: chatKeys.list(filter, q),
    queryFn: () => chatsApi.list(filter, q || undefined),
    refetchInterval: 15_000,
  });
}

/** One chat with its members. Refreshed every 30 seconds so "Active now" stays fresh. */
export function useChat(id: string | undefined) {
  return useQuery({ queryKey: chatKeys.detail(id ?? ''), queryFn: () => chatsApi.get(id ?? ''), enabled: !!id, refetchInterval: 30_000 });
}

export interface MessagePage {
  items: Message[];
  hasMore: boolean;
}
export type MessagePages = InfiniteData<MessagePage>;

/** Oldest first. UUIDv7 ids also sort by time, so the id is a safe tie-breaker. */
function byTime(a: Message, b: Message): number {
  return a.createdAt === b.createdAt ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.createdAt < b.createdAt ? -1 : 1;
}

/** Adds new messages and replaces changed ones (for example "seen" counts) in the newest page. */
export function mergeLatest(old: MessagePages | undefined, fresh: readonly Message[]): MessagePages | undefined {
  if (!old) return old;
  const [first, ...rest] = old.pages;
  if (!first) return old;
  const byId = new Map(first.items.map((m) => [m.id, m]));
  for (const m of fresh) byId.set(m.id, m);
  return { ...old, pages: [{ ...first, items: [...byId.values()].sort(byTime) }, ...rest] };
}

/** All loaded messages in reading order (oldest at the top). */
export function flatMessages(data: MessagePages | undefined): Message[] {
  return data ? [...data.pages].reverse().flatMap((p) => p.items) : [];
}

const POLL_MS = 4000;
const WINDOW = 30;

/**
 * Messages of one chat. The newest page loads first; "older" pages load on request.
 * While the screen is open (and visible) the newest messages are checked every few seconds.
 * This is simple polling; real-time push (WebSocket) can replace it later without changing the screen.
 */
export function useChatMessages(id: string | undefined) {
  const qc = useQueryClient();
  const key = chatKeys.messages(id ?? '');
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => chatsApi.messages(id ?? '', { before: pageParam, limit: 40 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.items[0]?.id : undefined),
    enabled: !!id,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const ready = query.isSuccess;
  useEffect(() => {
    if (!id || !ready) return undefined;
    const messagesKey = chatKeys.messages(id);
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await chatsApi.messages(id, { limit: WINDOW });
        if (stopped) return;
        const cached = qc.getQueryData<MessagePages>(messagesKey)?.pages[0]?.items.at(-1);
        const oldestFresh = res.items[0];
        // Too many new messages arrived to merge safely: load the chat again from the start.
        if (res.hasMore && cached && oldestFresh && byTime(cached, oldestFresh) < 0) {
          void qc.invalidateQueries({ queryKey: messagesKey });
          return;
        }
        const before = cached?.id;
        qc.setQueryData<MessagePages>(messagesKey, (old) => mergeLatest(old, res.items));
        if (res.items.some((m) => !before || m.id > before)) void qc.invalidateQueries({ queryKey: ['chats'] });
      } catch {
        /* a failed check is not shown; the next one tries again */
      }
    };
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [id, ready, qc]);

  return query;
}

/** Tells the server "I have read up to here" once for each new newest message from somebody else. */
export function useMarkRead(chatId: string | undefined, newest: Message | undefined, meId: string | undefined) {
  const qc = useQueryClient();
  const sent = useRef<string | null>(null);
  const newestId = newest?.id;
  const fromOther = !!newest && newest.sender.id !== meId;
  useEffect(() => {
    if (!chatId || !newestId || !fromOther || sent.current === newestId) return;
    sent.current = newestId;
    chatsApi
      .markRead(chatId, newestId)
      .then(() => {
        void qc.invalidateQueries({ queryKey: ['chats'] });
        void qc.invalidateQueries({ queryKey: countersKey });
      })
      .catch(() => {
        sent.current = null;
      });
  }, [chatId, newestId, fromOther, qc]);
}

/** Opens (or finds) the one-to-one chat with a friend. */
export function useOpenDirectChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => chatsApi.direct(userId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['chats'] }),
  });
}

export function useSendMessage(chatId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SendMessageBody) => chatsApi.send(chatId, body),
    onSuccess: (msg) => {
      qc.setQueryData<MessagePages>(chatKeys.messages(chatId), (old) => mergeLatest(old, [msg]));
      void qc.invalidateQueries({ queryKey: ['chats'] });
    },
  });
}

/** Send a post to somebody (used by the "Send" button under posts). */
export function useSharePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ chatId, postId }: { chatId: string; postId: string }) => chatsApi.send(chatId, { type: 'post', postId }),
    onSuccess: (_m, { postId }) => {
      void qc.invalidateQueries({ queryKey: ['chats'] });
      void qc.invalidateQueries({ queryKey: ['messages'] });
      void qc.invalidateQueries({ queryKey: ['post', postId] });
    },
  });
}

export function useCreateGroupChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; memberIds: string[]; photoUrl?: string }) => chatsApi.createGroup(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['chats'] }),
  });
}

/** Everything that changes a group's details. Each one stores the fresh details so the screen updates at once. */
export function useGroupAdmin(chatId: string) {
  const qc = useQueryClient();
  const store = (detail: ChatDetail) => {
    qc.setQueryData(chatKeys.detail(chatId), detail);
    void qc.invalidateQueries({ queryKey: ['chats'] });
  };
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: chatKeys.detail(chatId) });
    void qc.invalidateQueries({ queryKey: ['chats'] });
    void qc.invalidateQueries({ queryKey: chatKeys.messages(chatId) });
  };
  return {
    update: useMutation({ mutationFn: (body: { name?: string; photoUrl?: string | null; adminsOnlyEdit?: boolean }) => chatsApi.update(chatId, body), onSuccess: store }),
    addMembers: useMutation({ mutationFn: (userIds: string[]) => chatsApi.addMembers(chatId, userIds), onSuccess: (d) => { store(d); void qc.invalidateQueries({ queryKey: chatKeys.messages(chatId) }); } }),
    removeMember: useMutation({ mutationFn: (userId: string) => chatsApi.removeMember(chatId, userId), onSuccess: refresh }),
    makeAdmin: useMutation({ mutationFn: (userId: string) => chatsApi.makeAdmin(chatId, userId), onSuccess: refresh }),
    mute: useMutation({
      mutationFn: (muted: boolean) => chatsApi.mute(chatId, muted),
      onMutate: (muted) => qc.setQueryData<ChatDetail>(chatKeys.detail(chatId), (old) => (old ? { ...old, muted } : old)),
      onSettled: refresh,
    }),
  };
}

export type { ChatDetail, Conversation, Items, Message };
