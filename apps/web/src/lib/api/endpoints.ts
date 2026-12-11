import type {
  AllowRequestBody,
  AnswerReferenceBody,
  Applicant,
  ApplicationStatus,
  AuthResponse,
  Booking,
  ChatDetail,
  CompanyOverview,
  Conversation,
  Counters,
  CreateBookingBody,
  CreateCvLinkBody,
  CreatedCvLink,
  CompanyKind,
  CompanyRequest,
  CompanyTrust,
  CreateCompanyBody,
  CreateDocumentBody,
  CreateDocumentRequestBody,
  CreateJobBody,
  CreatePostBody,
  CreateReferenceBody,
  CreateReportBody,
  CreateServiceBody,
  CreateStoryBody,
  Cv,
  CvDocument,
  CvLang,
  CvLink,
  DocumentRequest,
  Features,
  Friend,
  FriendRequest,
  Group,
  Job,
  JobQuestion,
  JobRequirements,
  JobRequirementsView,
  Me,
  Message,
  MyCompany,
  MyCompanyChecks,
  MyReferences,
  MyVerification,
  Notification,
  OtpRequestResponse,
  Post,
  PostSearchSort,
  PostSearchType,
  PostSearchWhen,
  Reference,
  ReferenceInvite,
  RenewDocumentBody,
  Reply,
  SearchGroupsResult,
  SearchJobsResult,
  SearchPeopleResult,
  SearchPostsResult,
  SearchServicesResult,
  SearchTopResult,
  SendMessageBody,
  Service,
  ShareOnApplyBody,
  SharedBundle,
  StaffAudit,
  StaffDecisionBody,
  StaffDetail,
  StaffItemKind,
  StaffLoginBody,
  StaffQueueItem,
  StaffRevokeBody,
  StaffSession,
  StaffTeam,
  Story,
  StoryRailItem,
  SubmitCompanyCheckBody,
  SubmitIdBody,
  Suggestion,
  TagPage,
  TagSuggestion,
  TrendingTag,
  Training,
  TrainingBody,
  TrustPage,
  UpdateCompanyBody,
  UpdateMeBody,
  UpdateServiceBody,
  UploadResult,
  UserBrief,
  UserProfile,
  VaultDocument,
  ViewLink,
  WorkCard,
  WorkEntry,
  WorkEntryBody,
} from '@banglarmokh/contracts';
import type { MentionPlace } from '@banglarmokh/contracts/mentions';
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
export type FeedFilter = { kind?: 'post' | 'help'; topic?: string; tag?: string; media?: 'video'; cursor?: string; limit?: number };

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
  reply: (id: string, text: string, parentId?: string, mentions?: readonly MentionPlace[]) =>
    http.post<Reply>(`/posts/${id}/replies`, { text, ...(parentId ? { parentId } : {}), ...(mentions && mentions.length > 0 ? { mentions } : {}) }),
  /** People the writer may mention under this post: friends first, then people in the thread. Only people who can see the post. */
  mentionSuggestions: (id: string, q: string, signal?: AbortSignal) => http.get<Items<UserBrief>>(`/posts/${id}/mention-suggestions`, { query: { q }, signal }),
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

/** A file is sent for up to this long (the usual limit of 20 seconds is too short for a photo on a weak network). */
const UPLOAD_TIMEOUT_MS = 90_000;

export interface UploadOptions {
  /** Cancels the upload (the person removed the photo or left the screen). */
  signal?: AbortSignal;
  /** How much has gone, from 0 to 1. */
  onProgress?: (fraction: number) => void;
}

export const uploadsApi = {
  upload: (kind: 'image' | 'video' | 'audio', file: Blob, filename: string, options?: UploadOptions) => {
    const form = new FormData();
    form.append('file', file, filename);
    if (!options) return http.upload<UploadResult>('/uploads', form, { query: { kind } });
    return http.upload<UploadResult>('/uploads', form, {
      query: { kind },
      signal: options.signal,
      onUploadProgress: options.onProgress,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
  },
};

/* ---------- Tags and search ---------- */

export interface PostFilters {
  city?: string;
  type?: PostSearchType;
  when?: PostSearchWhen;
  sort?: PostSearchSort;
}
export interface JobSearchFilters {
  city?: string;
  category?: string;
  housing?: boolean;
  payMin?: number;
}
export interface ServiceSearchFilters {
  city?: string;
  category?: string;
}

export const tagsApi = {
  suggest: (q: string, signal?: AbortSignal) => http.get<Items<TagSuggestion>>('/tags/suggest', { query: { q }, signal }),
  trending: () => http.get<Items<TrendingTag>>('/tags/trending'),
  lookup: (name: string) => http.get<TagPage>('/tags/lookup', { query: { name } }),
};

export const searchApi = {
  top: (q: string, signal?: AbortSignal) => http.get<SearchTopResult>('/search/top', { query: { q }, signal }),
  posts: (q: string, f: PostFilters & { cursor?: string; limit?: number }, signal?: AbortSignal) =>
    http.get<SearchPostsResult>('/search/posts', { query: { q, ...f, limit: f.limit ?? 20 }, signal }),
  people: (q: string, f: { city?: string }, signal?: AbortSignal) => http.get<SearchPeopleResult>('/search/people', { query: { q, ...f }, signal }),
  groups: (q: string, signal?: AbortSignal) => http.get<SearchGroupsResult>('/search/groups', { query: { q }, signal }),
  jobs: (q: string, f: JobSearchFilters & { cursor?: string; limit?: number }, signal?: AbortSignal) =>
    http.get<SearchJobsResult>('/search/jobs', { query: { q, ...f, housing: f.housing ? 'true' : undefined, limit: f.limit ?? 20 }, signal }),
  services: (q: string, f: ServiceSearchFilters & { cursor?: string; limit?: number }, signal?: AbortSignal) =>
    http.get<SearchServicesResult>('/search/services', { query: { q, ...f, limit: f.limit ?? 20 }, signal }),
};

/* ---------- Jobs, the employer panel, services, bookings and the CV ---------- */

export type JobFilter = { city?: string; category?: string; q?: string };
export type ServiceFilter = { category?: string; q?: string; scope?: 'all' | 'mine' };

export const jobsApi = {
  list: (f: JobFilter & { cursor?: string }) => http.get<Page<Job>>('/jobs', { query: { ...f, limit: 20 } }),
  get: (id: string) => http.get<Job>(`/jobs/${id}`),
  create: (body: CreateJobBody) => http.post<Job>('/jobs', body),
  setStatus: (id: string, status: 'active' | 'closed') => http.patch<Job>(`/jobs/${id}`, { status }),
  remove: (id: string) => http.delete<{ ok: true }>(`/jobs/${id}`),
  apply: (id: string, note: string) => http.post<{ status: ApplicationStatus }>(`/jobs/${id}/apply`, { note }),
  contact: (id: string) => http.post<Conversation>(`/jobs/${id}/contact`),
  questions: (id: string) => http.get<Items<JobQuestion>>(`/jobs/${id}/questions`),
  ask: (id: string, text: string) => http.post<JobQuestion>(`/jobs/${id}/questions`, { text }),
  answer: (id: string, questionId: string, text: string) => http.post<JobQuestion>(`/jobs/${id}/questions/${questionId}/answer`, { text }),
  removeQuestion: (id: string, questionId: string) => http.delete<{ ok: true }>(`/jobs/${id}/questions/${questionId}`),
};

export const companyApi = {
  mine: () => http.get<{ company: MyCompany | null }>('/companies/mine'),
  create: (body: CreateCompanyBody) => http.post<MyCompany>('/companies', body),
  update: (body: UpdateCompanyBody) => http.patch<MyCompany>('/companies/mine', body),
  overview: () => http.get<CompanyOverview>('/companies/mine/overview'),
  applicants: (cursor?: string) => http.get<Page<Applicant>>('/companies/mine/applicants', { query: { cursor, limit: 20 } }),
  setApplicantStatus: (id: string, status: ApplicationStatus) => http.patch<{ status: ApplicationStatus }>(`/companies/mine/applicants/${id}`, { status }),
  contactApplicant: (id: string) => http.post<Conversation>(`/companies/mine/applicants/${id}/contact`),
};

export const servicesApi = {
  list: (f: ServiceFilter & { cursor?: string }) => http.get<Page<Service>>('/services', { query: { ...f, limit: 20 } }),
  create: (body: CreateServiceBody) => http.post<Service>('/services', body),
  update: (id: string, body: UpdateServiceBody) => http.patch<Service>(`/services/${id}`, body),
  remove: (id: string) => http.delete<{ ok: true }>(`/services/${id}`),
  book: (id: string, body: CreateBookingBody) => http.post<Booking>(`/services/${id}/book`, body),
  contact: (id: string) => http.post<Conversation>(`/services/${id}/contact`),
};

export const bookingsApi = {
  list: (role: 'customer' | 'provider', cursor?: string) => http.get<Page<Booking>>('/bookings', { query: { role, cursor, limit: 20 } }),
  setStatus: (id: string, status: 'accepted' | 'declined' | 'completed' | 'cancelled') => http.patch<Booking>(`/bookings/${id}`, { status }),
  rate: (id: string, rating: number) => http.post<Booking>(`/bookings/${id}/rate`, { rating }),
  contact: (id: string) => http.post<Conversation>(`/bookings/${id}/contact`),
};

export const cvApi = {
  get: () => http.get<{ cv: Cv | null }>('/cv'),
};

/** Change 6: the profile is the CV. Work card, work history, training, the CV paper, private links and the QR page. */
export const profileApi = {
  features: () => http.get<Features>('/features'),
  /** The person's own work card (everything, whatever the audience switch says). */
  myWork: () => http.get<WorkCard>('/me/work'),
  /** Somebody else's work card. The server answers with empty lists when this viewer may not see it. */
  workOf: (id: string) => http.get<WorkCard>(`/users/${id}/work`),
  addWork: (body: WorkEntryBody) => http.post<WorkEntry>('/me/work-history', body),
  updateWork: (id: string, body: WorkEntryBody) => http.put<WorkEntry>(`/me/work-history/${id}`, body),
  removeWork: (id: string) => http.delete<{ ok: true }>(`/me/work-history/${id}`),
  addTraining: (body: TrainingBody) => http.post<Training>('/me/trainings', body),
  updateTraining: (id: string, body: TrainingBody) => http.put<Training>(`/me/trainings/${id}`, body),
  removeTraining: (id: string) => http.delete<{ ok: true }>(`/me/trainings/${id}`),
  cvDocument: (q: { lang: CvLang; photo: boolean; tick: boolean }) =>
    http.get<CvDocument>('/me/cv-document', { query: { lang: q.lang, photo: q.photo ? '1' : '0', tick: q.tick ? '1' : '0' } }),
  cvLinks: () => http.get<Items<CvLink>>('/me/cv-links'),
  createCvLink: (body: CreateCvLinkBody) => http.post<CreatedCvLink>('/me/cv-links', body),
  stopCvLink: (id: string) => http.post<{ ok: true }>(`/me/cv-links/${id}/stop`),
  resetTrustCode: () => http.post<{ ok: true }>('/me/trust-code/reset'),
};

/**
 * Phases 6 and 7, the worker side: the locked papers box, the ID and Work-ready checks, references and what a job needs.
 * Each part answers 404 while its switch is off (GET /features says which are on).
 */
export const trustApi = {
  /** A photo of a paper. It goes to the locked store, never to /uploads. The answer is only an id. */
  uploadPrivateFile: (purpose: 'vault' | 'check', file: Blob, onProgress?: (fraction: number) => void) => {
    const form = new FormData();
    form.append('file', file, 'paper.jpg');
    return http.upload<{ id: string }>('/private-files', form, { query: { purpose }, onUploadProgress: onProgress, timeoutMs: 90_000 });
  },
  documents: () => http.get<Items<VaultDocument>>('/me/documents'),
  addDocument: (body: CreateDocumentBody) => http.post<VaultDocument>('/me/documents', body),
  removeDocument: (id: string) => http.delete<{ ok: true }>(`/me/documents/${id}`),
  renewDocument: (id: string, body: RenewDocumentBody) => http.post<VaultDocument>(`/me/documents/${id}/renew`, body),
  requests: () => http.get<Items<DocumentRequest>>('/me/document-requests'),
  allow: (id: string, body: AllowRequestBody) => http.post<DocumentRequest>(`/me/document-requests/${id}/allow`, body),
  decline: (id: string) => http.post<DocumentRequest>(`/me/document-requests/${id}/decline`),
  stop: (id: string) => http.post<DocumentRequest>(`/me/document-requests/${id}/stop`),
  shareOnApply: (body: ShareOnApplyBody) => http.post<DocumentRequest>('/me/document-requests/on-apply', body),
  verification: () => http.get<MyVerification>('/me/verification'),
  submitId: (body: SubmitIdBody) => http.post<MyVerification>('/me/verification/id', body),
  submitWorkReady: () => http.post<MyVerification>('/me/verification/work-ready'),
  references: () => http.get<MyReferences>('/me/references'),
  askReference: (body: CreateReferenceBody) => http.post<Reference>('/me/references', body),
  removeReference: (id: string) => http.delete<{ ok: true }>(`/me/references/${id}`),
  jobRequirements: (jobId: string) => http.get<JobRequirementsView>(`/jobs/${jobId}/requirements`),
  setJobRequirements: (jobId: string, body: JobRequirements) => http.put<JobRequirementsView>(`/jobs/${jobId}/requirements`, body),
};

/** Phases 6 and 7, the company side: its checks, the papers it asks for, and the papers workers allowed it to see. */
export const companyTrustApi = {
  checks: () => http.get<MyCompanyChecks>('/companies/mine/checks'),
  submitCheck: (body: SubmitCompanyCheckBody) => http.post<MyCompanyChecks>('/companies/mine/checks', body),
  setKind: (kind: CompanyKind) => http.put<MyCompanyChecks>('/companies/mine/kind', { kind }),
  ask: (body: CreateDocumentRequestBody) => http.post<CompanyRequest>('/companies/mine/document-requests', body),
  asked: () => http.get<Items<CompanyRequest>>('/companies/mine/document-requests'),
  withdraw: (id: string) => http.delete<{ ok: true }>(`/companies/mine/document-requests/${id}`),
  shared: () => http.get<Items<SharedBundle>>('/companies/mine/shared-papers'),
  /** Step 1 of a look: a link that works 5 minutes, once. */
  viewLink: (shareId: string) => http.post<ViewLink>(`/companies/mine/shares/${shareId}/view`),
  /** Step 2 of a look: the marked copy. */
  privateView: (token: string) => http.blob(`/companies/mine/private-view/${token}`),
  /** What a worker sees on a company page: the dated checks (and for an agency the promise and the counts). */
  trustOf: (companyId: string) => http.get<CompanyTrust>(`/companies/${companyId}/trust`),
};

/**
 * The staff screen. The team has its own token (never the login of a person): every call here is sent with it and the
 * login of the person is not touched.
 */
export const staffApi = {
  login: (body: StaffLoginBody) => http.post<StaffSession>('/staff/login', body, { auth: false }),
  logout: (token: string) => http.post<{ ok: true }>('/staff/logout', undefined, { bearer: token }),
  queue: (token: string) => http.get<Items<StaffQueueItem>>('/staff/queue', { bearer: token }),
  item: (token: string, kind: StaffItemKind, id: string) => http.get<StaffDetail>(`/staff/items/${kind}/${id}`, { bearer: token }),
  file: (token: string, kind: StaffItemKind, id: string, fileId: string) => http.blob(`/staff/items/${kind}/${id}/files/${fileId}`, { bearer: token }),
  decide: (token: string, kind: StaffItemKind, id: string, body: StaffDecisionBody) => http.post<{ ok: true }>(`/staff/items/${kind}/${id}/decision`, body, { bearer: token }),
  revoke: (token: string, kind: StaffItemKind, id: string, body: StaffRevokeBody) => http.post<{ ok: true }>(`/staff/items/${kind}/${id}/revoke`, body, { bearer: token }),
  audit: (token: string) => http.get<StaffAudit>('/staff/audit', { bearer: token }),
  team: (token: string) => http.get<StaffTeam>('/staff/team', { bearer: token }),
};

/** The pages that work WITHOUT a login. They send no token on purpose. */
export const publicApi = {
  cv: (token: string) => http.get<CvDocument>(`/public/cv/${token}`, { auth: false }),
  trust: (code: string) => http.get<TrustPage>(`/public/trust/${code}`, { auth: false }),
  /** The page of the person who is asked to confirm a job (a reference). */
  reference: (token: string) => http.get<ReferenceInvite>(`/public/references/${token}`, { auth: false }),
  answerReference: (token: string, body: AnswerReferenceBody) => http.post<{ ok: true }>(`/public/references/${token}`, body, { auth: false }),
};
