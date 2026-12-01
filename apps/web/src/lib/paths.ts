/** Every address in the app, in one place. Screens call these instead of writing strings by hand. */
export const paths = {
  home: '/',
  welcome: '/welcome',
  profile: (userId: string, meId?: string | null) => (userId === meId ? '/profile' : `/u/${userId}`),
  post: (id: string) => `/post/${id}`,
  newPost: (query?: { kind?: 'help'; group?: string }) => {
    const p = new URLSearchParams();
    if (query?.kind) p.set('kind', query.kind);
    if (query?.group) p.set('group', query.group);
    const qs = p.toString();
    return qs ? `/post/new?${qs}` : '/post/new';
  },
  video: (postId: string) => `/video/${postId}`,
  chats: '/chats',
  newGroup: '/chats/new',
  chat: (id: string) => `/chats/${id}`,
  chatInfo: (id: string) => `/chats/${id}/info`,
  report: (type: 'post' | 'reply' | 'user' | 'story' | 'message' | 'chat', id: string) => `/report?type=${type}&id=${encodeURIComponent(id)}`,
  stories: (userId: string) => `/stories/${userId}`,
  newStory: '/story/new',
  group: (id: string) => `/groups/${id}`,
  call: {
    incoming: (userId: string) => `/call/incoming/${userId}`,
    voice: (userId: string) => `/call/voice/${userId}`,
    video: (userId: string) => `/call/video/${userId}`,
    group: (chatId: string) => `/call/group/${chatId}`,
  },
} as const;
