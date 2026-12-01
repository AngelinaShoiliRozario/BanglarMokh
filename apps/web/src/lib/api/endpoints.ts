import type {
  AuthResponse,
  ChatDetail,
  Conversation,
  Counters,
  CreatePostBody,
  CreateReportBody,
  CreateStoryBody,
  Friend,
  FriendRequest,
  Group,
  Me,
  Message,
  Notification,
  OtpRequestResponse,
  Post,
  Reply,
  SendMessageBody,
  Story,
  StoryRailItem,
  Suggestion,
  UpdateMeBody,
  UploadResult,
  UserBrief,
  UserProfile,
} from '@banglarmokh/contracts';
import { http } from './http';

/**
 * One typed function per API route. Screens never write URLs by hand.
 * Everything here maps 1:1 to apps/api/src/modules/*.
 */

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
export interface Items<T> {
  items: T[];
}

export type Country = 'PT' | 'BD';
export type FeedFilter = { kind?: 'post' | 'help'; topic?: string; cursor?: string; limit?: number };

export const authApi = {
  requestOtp: (body: { country: Country; number: string }) => http.post<OtpRequestResponse>('/auth/otp/request', body, { auth: false }),
  verifyOtp: (body: { country: Country; number: string; challengeId: string; code: string }) =>
    http.post<AuthResponse>('/auth/otp/verify', body, { auth: false }),
  logout: () => http.post<{ ok: true }>('/auth/logout', undefined, { auth: false }),
};

export const meApi = {
  get: () => http.get<Me>('/me'),
  update: (body: UpdateMeBody) => http.patch<Me>('/me', body),
  remove: () => http.delete<{ ok: true }>('/me'),
  counters: () => http.get<Counters>('/me/counters'),
  blocks: () => http.get<Items<UserBrief>>('/me/blocks'),
};

export const usersApi = {
  search: (q: string, signal?: AbortSignal) => http.get<Items<UserBrief>>('/users/search', { query: { q }, signal }),
  profile: (id: string) => http.get<UserProfile>(`/users/${id}`),
  posts: (id: string, cursor?: string) => http.get<Page<Post>>(`/users/${id}/posts`, { query: { cursor, limit: 20 } }),
  photos: (id: string, cursor?: string) => http.get<Page<Post>>(`/users/${id}/photos`, { query: { cursor, limit: 30 } }),
  block: (id: string) => http.post<{ ok: true }>(`/users/${id}/block`),
  unblock: (id: string) => http.delete<{ ok: true }>(`/users/${id}/block`),
  follow: (id: string) => http.post<{ ok: true }>(`/users/${id}/follow`),
  unfollow: (id: string) => http.delete<{ ok: true }>(`/users/${id}/follow`),
};

export const postsApi = {
  feed: (f: FeedFilter) => http.get<Page<Post>>('/feed', { query: { ...f, limit: f.limit ?? 20 } }),
  get: (id: string) => http.get<Post>(`/posts/${id}`),
  create: (body: CreatePostBody) => http.post<Post>('/posts', body),
  remove: (id: string) => http.delete<{ ok: true }>(`/posts/${id}`),
  like: (id: string) => http.post<{ liked: boolean; likeCount: number }>(`/posts/${id}/like`),
  unlike: (id: string) => http.delete<{ liked: boolean; likeCount: number }>(`/posts/${id}/like`),
  save: (id: string) => http.post<{ saved: boolean }>(`/posts/${id}/save`),
  unsave: (id: string) => http.delete<{ saved: boolean }>(`/posts/${id}/save`),
  view: (id: string) => http.post<{ ok: true }>(`/posts/${id}/view`),
  replies: (id: string) => http.get<Items<Reply>>(`/posts/${id}/replies`),
  reply: (id: string, text: string) => http.post<Reply>(`/posts/${id}/replies`, { text }),
  helpful: (replyId: string) => http.post<{ helpful: boolean; helpfulCount: number }>(`/replies/${replyId}/helpful`),
  unhelpful: (replyId: string) => http.delete<{ helpful: boolean; helpfulCount: number }>(`/replies/${replyId}/helpful`),
  markSolution: (postId: string, replyId: string) => http.post<{ ok: true }>(`/posts/${postId}/solution`, { replyId }),
};

export const storiesApi = {
  rail: () => http.get<Items<StoryRailItem>>('/stories'),
  byAuthor: (userId: string) => http.get<Items<Story>>(`/stories/by/${userId}`),
  create: (body: CreateStoryBody) => http.post<Story>('/stories', body),
  view: (id: string) => http.post<{ ok: true }>(`/stories/${id}/view`),
  like: (id: string) => http.post<{ ok: true }>(`/stories/${id}/like`),
  unlike: (id: string) => http.delete<{ ok: true }>(`/stories/${id}/like`),
  remove: (id: string) => http.delete<{ ok: true }>(`/stories/${id}`),
};

export const groupsApi = {
  list: (filter: 'all' | 'mine' | 'city' | 'topic', q?: string) => http.get<Items<Group>>('/groups', { query: { filter, q } }),
  get: (id: string) => http.get<Group>(`/groups/${id}`),
  join: (id: string) => http.post<Group>(`/groups/${id}/join`),
  leave: (id: string) => http.delete<Group>(`/groups/${id}/join`),
  posts: (id: string, cursor?: string) => http.get<Page<Post>>(`/groups/${id}/posts`, { query: { cursor, limit: 20 } }),
};

export const friendsApi = {
  list: () => http.get<{ items: Friend[]; total: number }>('/friends'),
  requests: () => http.get<Items<FriendRequest>>('/friends/requests'),
  suggestions: () => http.get<Items<Suggestion>>('/friends/suggestions'),
  send: (userId: string) => http.post<{ status: 'requested' | 'friends'; requestId: string | null }>('/friends/requests', { userId }),
  accept: (requestId: string) => http.post<{ ok: true }>(`/friends/requests/${requestId}/accept`),
  decline: (requestId: string) => http.post<{ ok: true }>(`/friends/requests/${requestId}/decline`),
  cancel: (requestId: string) => http.delete<{ ok: true }>(`/friends/requests/${requestId}`),
  unfriend: (userId: string) => http.delete<{ ok: true }>(`/friends/${userId}`),
};

export const chatsApi = {
  list: (filter: 'all' | 'unread' | 'groups', q?: string) => http.get<Items<Conversation>>('/chats', { query: { filter, q } }),
  direct: (userId: string) => http.post<Conversation>('/chats/direct', { userId }),
  createGroup: (body: { name: string; memberIds: string[]; photoUrl?: string }) => http.post<Conversation>('/chats/group', body),
  get: (id: string) => http.get<ChatDetail>(`/chats/${id}`),
  update: (id: string, body: { name?: string; photoUrl?: string | null; adminsOnlyEdit?: boolean }) => http.patch<ChatDetail>(`/chats/${id}`, body),
  addMembers: (id: string, userIds: string[]) => http.post<ChatDetail>(`/chats/${id}/members`, { userIds }),
  removeMember: (id: string, userId: string) => http.delete<{ ok: true }>(`/chats/${id}/members/${userId}`),
  makeAdmin: (id: string, userId: string) => http.post<{ ok: true }>(`/chats/${id}/admins/${userId}`),
  mute: (id: string, muted: boolean) => http.put<{ ok: true }>(`/chats/${id}/mute`, { muted }),
  messages: (id: string, q: { before?: string; after?: string; limit?: number }) =>
    http.get<{ items: Message[]; hasMore: boolean }>(`/chats/${id}/messages`, { query: q }),
  send: (id: string, body: SendMessageBody) => http.post<Message>(`/chats/${id}/messages`, body),
  markRead: (id: string, messageId: string) => http.post<{ ok: true }>(`/chats/${id}/read`, { messageId }),
};

export const notificationsApi = {
  list: (cursor?: string) => http.get<Page<Notification>>('/notifications', { query: { cursor, limit: 30 } }),
  readAll: () => http.post<{ ok: true }>('/notifications/read-all'),
  read: (id: string) => http.post<{ ok: true }>(`/notifications/${id}/read`),
};

export const reportsApi = {
  create: (body: Omit<CreateReportBody, 'alsoBlock'> & { alsoBlock?: boolean }) =>
    http.post<{ ok: true; blocked: boolean; authorName: string | null }>('/reports', body),
};

export const uploadsApi = {
  upload: (kind: 'image' | 'video' | 'audio', file: Blob, filename: string) => {
    const form = new FormData();
    form.append('file', file, filename);
    return http.upload<UploadResult>('/uploads', form, { query: { kind } });
  },
};
