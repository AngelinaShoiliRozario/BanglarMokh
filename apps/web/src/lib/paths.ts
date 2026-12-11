/** Every address in the app, in one place. Screens call these instead of writing strings by hand. */
export const paths = {
  home: '/',
  welcome: '/welcome',
  jobs: '/jobs',
  services: '/services',
  /** The employer / company portal (the "Company / Agency" mode at the top of the app). */
  company: '/company',
  /** Bookings made with you, and bookings you made. */
  bookings: '/bookings',
  /** My own profile (the round photo at the top of the home screen opens it). */
  myProfile: '/profile',
  /** The screen where I change my own profile (name, photo, trade, skills, languages, "open to work"). */
  editProfile: '/profile/edit',
  /** My CV: made from my profile, with the PDF button and the private links. */
  cv: '/cv',
  /** The page a private CV link opens. It works without login. The secret is the last part of the address. */
  publicCv: (token: string) => `/c/${token}`,
  /** The page a CV's QR code opens: only the name and the checks. It works without login. */
  trust: (code: string) => `/v/${code}`,
  /** My papers: the locked box with my passport, permit and so on, and who may see them. Off until the feature is switched on. */
  documents: '/profile/documents',
  /** My checks: the ID check, the work-ready check and the references, with what each one means. */
  verify: '/profile/verify',
  /** The company side: the papers workers allowed me to see. */
  companyPapers: '/company/papers',
  /** The company side: the checks that show on my company page. */
  companyChecks: '/company/checks',
  /** The public page of one company or agency, with its dated checks. */
  companyPage: (id: string) => `/companies/${id}`,
  /** The page a reference link opens. It works without login. The secret is the last part of the address. */
  reference: (token: string) => `/r/${token}`,
  /** The staff screen (checkers). Not linked from anywhere in the app: staff type the address. */
  staff: '/staff',
  search: '/search',
  /** The search page with the People tab already chosen (the "Find people" button of Community). */
  searchPeople: '/search?tab=people',
  /** The search page with a text already typed. A tag opens as "#room": every link to one tag is the same address. */
  searchFor: (q: string, tab?: 'top' | 'posts' | 'people' | 'groups' | 'jobs' | 'services') => {
    const p = new URLSearchParams({ q });
    if (tab && tab !== 'top') p.set('tab', tab);
    return `/search?${p.toString()}`;
  },
  /** The page of one tag (a search for "#room"). `name` is the standard form, without "#". */
  tag: (name: string) => `/search?${new URLSearchParams({ q: `#${name}` }).toString()}`,
  /** Community: Friends and Groups together. It is one button of the bottom bar. */
  community: '/community',
  /**
   * The Friends side and the Groups side of Community. The old addresses /friends and /groups still work:
   * they forward here, so old links, bookmarks and notifications are not broken.
   */
  friends: '/community?view=friends',
  groups: '/community?view=groups',
  /** A short page about scams. The safety line on Home opens it. */
  safety: '/safety',
  notifications: '/notifications',
  settings: '/settings',
  profile: (userId: string, meId?: string | null) => (userId === meId ? '/profile' : `/u/${userId}`),
  post: (id: string) => `/post/${id}`,
  newPost: (query?: { kind?: 'help'; group?: string; topic?: string; tag?: string }) => {
    const p = new URLSearchParams();
    if (query?.kind) p.set('kind', query.kind);
    if (query?.group) p.set('group', query.group);
    if (query?.topic) p.set('topic', query.topic);
    if (query?.tag) p.set('tag', query.tag);
    const qs = p.toString();
    return qs ? `/post/new?${qs}` : '/post/new';
  },
  video: (postId: string) => `/video/${postId}`,
  chats: '/chats',
  newGroup: '/chats/new',
  chat: (id: string) => `/chats/${id}`,
  chatInfo: (id: string) => `/chats/${id}/info`,
  report: (type: 'post' | 'reply' | 'user' | 'story' | 'message' | 'chat' | 'job' | 'service' | 'tag' | 'company', id: string) => `/report?type=${type}&id=${encodeURIComponent(id)}`,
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
