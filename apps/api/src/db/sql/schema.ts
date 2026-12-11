/**
 * Table types for Kysely. Property names are camelCase in code and snake_case in the database
 * (the CamelCasePlugin converts them). Every id is a UUIDv7 string made by the app.
 * Every timestamp is a UTC ISO-8601 string (SQLite: TEXT, PostgreSQL: timestamptz).
 * Booleans are 0/1 integers so both databases behave the same.
 */

export interface UsersTable {
  id: string;
  phoneHash: string;
  phoneCountry: string;
  name: string;
  nameLower: string;
  nameBn: string | null;
  bio: string;
  city: string | null;
  district: string | null;
  area: string | null;
  speaks: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  uiLang: string;
  /** Who may send me an alert when they mention me in a comment: everyone | friends | off. */
  mentionAlerts: string;
  /** The work card (Change 6). */
  trade: string | null;
  /** JSON text: ["Cooking", "Forklift"] */
  skills: string;
  /** JSON text: [{"name":"Portuguese","level":"a2"}] */
  languages: string;
  openToWork: number;
  /** YYYY-MM-DD */
  openFrom: string | null;
  openAudience: string; // everyone | employers | nobody
  workVisibility: string; // friends | everyone
  helpedCount: number;
  status: string; // active | suspended | deleted
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface OtpChallengesTable {
  id: string;
  phoneHash: string;
  codeHash: string;
  attempts: number;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export interface SessionsTable {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  userAgent: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface UploadsTable {
  id: string;
  ownerId: string;
  kind: string; // image | video | audio
  url: string;
  bytes: number;
  /** Size of the stored picture or video (set by the server after it re-draws the picture or measures the video). null for audio. */
  width: number | null;
  height: number | null;
  /** Length of a video in whole seconds, measured by the server. null for pictures, audio and old videos. */
  durationSec: number | null;
  createdAt: string;
}

export interface PostsTable {
  id: string;
  authorId: string;
  kind: string; // post | help
  text: string;
  topic: string | null;
  /** The text in the form search compares (lower case, no accents on Latin letters). The server fills it when the post is made. */
  searchText: string;
  audience: string; // public | friends | group
  groupId: string | null;
  city: string | null;
  likeCount: number;
  replyCount: number;
  shareCount: number;
  viewCount: number;
  solvedReplyId: string | null;
  solvedAt: string | null;
  status: string; // visible | hidden | removed
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** The pictures (or the one video) of a post, in the order the author chose. */
export interface PostMediaTable {
  postId: string;
  position: number;
  type: string; // image | video
  url: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export interface RepliesTable {
  id: string;
  postId: string;
  authorId: string;
  text: string;
  helpfulCount: number;
  status: string;
  /** The comment this one answers (same post), or null for a comment under the post. */
  parentId: string | null;
  /** 0 = under the post, 1 = reply to a comment, 2 = reply to a reply. */
  depth: number;
  createdAt: string;
  deletedAt: string | null;
}

/**
 * The people a comment mentions, and where "@Name" sits in the comment text (UTF-16 units on the trimmed text).
 * Only mentions the server has checked are stored.
 */
export interface ReplyMentionsTable {
  replyId: string;
  userId: string;
  placeStart: number;
  placeLength: number;
}

/** One table for every "a user did X to Y" fact. The kind says what Y is. */
export interface ReactionsTable {
  userId: string;
  kind: string; // post_like | post_save | reply_helpful | story_like | story_view | follow
  targetId: string;
  createdAt: string;
}

export interface StoriesTable {
  id: string;
  authorId: string;
  mediaUrl: string | null;
  bgColor: string | null;
  caption: string;
  linkUrl: string | null;
  linkTitle: string | null;
  audience: string; // friends | public
  createdAt: string;
  expiresAt: string;
  deletedAt: string | null;
}

export interface FriendRequestsTable {
  id: string;
  fromId: string;
  toId: string;
  status: string; // pending | accepted | declined | canceled
  createdAt: string;
  respondedAt: string | null;
}

/** Friendship is stored as two rows (a->b and b->a) so every query is a simple lookup. */
export interface FriendshipsTable {
  userId: string;
  friendId: string;
  createdAt: string;
}

export interface BlocksTable {
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface ReportsTable {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: string; // open | reviewing | actioned | dismissed
  createdAt: string;
}

export interface GroupsTable {
  id: string;
  slug: string;
  name: string;
  kind: string; // city | region | topic
  about: string;
  mark: string;
  tone: number;
  memberCount: number;
  createdAt: string;
}

export interface GroupMembersTable {
  groupId: string;
  userId: string;
  role: string; // member | moderator
  joinedAt: string;
}

export interface ConversationsTable {
  id: string;
  kind: string; // direct | group
  title: string | null;
  photoUrl: string | null;
  createdBy: string | null;
  directKey: string | null;
  adminsOnlyEdit: number;
  lastMessageId: string | null;
  lastMessageAt: string | null;
  /** null = a normal chat between friends. 'marketplace' = started from a job or a service. */
  context: string | null;
  createdAt: string;
}

export interface ConversationMembersTable {
  conversationId: string;
  userId: string;
  role: string; // admin | member
  muted: number;
  lastReadMessageId: string | null;
  joinedAt: string;
}

export interface MessagesTable {
  id: string;
  conversationId: string;
  senderId: string;
  type: string; // text | photo | video | voice | post | system
  text: string | null;
  mediaUrl: string | null;
  durationSec: number | null;
  postId: string | null;
  createdAt: string;
  deletedAt: string | null;
}

export interface NotificationsTable {
  id: string;
  userId: string;
  type: string;
  actorId: string | null;
  targetType: string | null;
  targetId: string | null;
  data: string; // JSON text
  readAt: string | null;
  createdAt: string;
}

/* ---------- Jobs and Services portals ---------- */

/** An employer. One per person. `nipc` is private (only the owner sees it). `verifiedAt` is set by staff, never by the user. */
export interface CompaniesTable {
  id: string;
  ownerId: string;
  name: string;
  nipc: string | null;
  city: string;
  about: string;
  verifiedAt: string | null;
  /** company | agency (Phase 7). */
  kind: string;
  /** Set when fee reports suspend an agency until a person reviews the case. */
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobsTable {
  id: string;
  companyId: string;
  title: string;
  city: string;
  location: string;
  category: string;
  salary: string;
  /** The monthly pay in euros, read from the salary text. null when the text does not clearly say a pay per month. Used by the search filter only. */
  payMonth: number | null;
  accommodation: string; // provided | shared | none
  perks: string; // JSON text: ["12-month contract", ...]
  language: string;
  status: string; // active | closed | hidden
  createdAt: string;
  updatedAt: string;
}

export interface JobApplicationsTable {
  id: string;
  jobId: string;
  applicantId: string;
  status: string; // new | shortlisted | interview | hired | rejected
  note: string;
  /** JSON text: a copy of the CV at the moment of applying. Later CV edits do not change it. */
  cv: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobQuestionsTable {
  id: string;
  jobId: string;
  authorId: string;
  text: string;
  answer: string | null;
  answeredAt: string | null;
  status: string; // visible | hidden
  createdAt: string;
}

/** One row per (job, person who saw it). Only the count is ever shown, to the company. */
export interface JobViewsTable {
  jobId: string;
  userId: string;
  createdAt: string;
}

export interface ServicesTable {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  rate: string;
  area: string;
  bio: string;
  status: string; // active | paused | hidden
  createdAt: string;
  updatedAt: string;
}

export interface BookingsTable {
  id: string;
  serviceId: string;
  customerId: string;
  providerId: string;
  day: string; // YYYY-MM-DD
  slot: string; // morning | afternoon | evening
  address: string;
  status: string; // requested | accepted | declined | completed | cancelled
  rating: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CvsTable {
  userId: string;
  fullName: string;
  phone: string;
  legalStatus: string;
  city: string;
  skills: string;
  updatedAt: string;
}

/** One hashtag. `name` is its standard form (NFC, lower case) and is unique; `label` is how the first person wrote it. */
export interface TagsTable {
  id: string;
  name: string;
  label: string;
  /** 1 = hidden by staff or by enough reports from trusted accounts: it shows no posts and cannot be used in new posts. */
  hidden: number;
  createdAt: string;
}

/** The tags of a post, in the order the author wrote them. */
export interface PostTagsTable {
  postId: string;
  tagId: string;
  position: number;
  createdAt: string;
}

/** A job the person did before. `confirmedAt` is set only when the employer confirmed it (references, behind a switch). */
export interface WorkHistoryTable {
  id: string;
  userId: string;
  title: string;
  employer: string;
  city: string;
  startMonth: string; // YYYY-MM
  endMonth: string | null; // null = still there
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrainingsTable {
  id: string;
  userId: string;
  kind: string; // training | licence
  title: string;
  issuer: string;
  year: number | null;
  validUntil: string | null; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

/**
 * A private CV link. Only the HASH of the secret part of the address is kept, so a copy of the database cannot open any link.
 * `phone` is the number the person typed for THIS link (null = hidden). The address of whoever opens the link is never saved.
 */
export interface CvLinksTable {
  id: string;
  userId: string;
  tokenHash: string;
  lang: string; // pt | en | bn
  showPhoto: number;
  showTick: number;
  phone: string | null;
  createdAt: string;
  expiresAt: string;
  opens: number;
  stoppedAt: string | null;
}

/** The code inside the QR of a CV. The page it opens shows only the name and the checked ticks. The person can replace it. */
export interface TrustPagesTable {
  userId: string;
  code: string;
  createdAt: string;
}

/* ---------- Phase 6 and 7: private papers, checks, references, staff (migration 009) ---------- */

/** One locked file. The bytes are in PRIVATE_DIR, encrypted. `wrappedKey` is the data key, locked with the master key. */
export interface PrivateFilesTable {
  id: string;
  ownerId: string;
  purpose: string; // vault | check
  wrappedKey: string;
  keyVersion: number;
  size: number;
  mime: string;
  createdAt: string;
  claimedAt: string | null;
  deleteAfter: string | null;
}

export interface StaffUsersTable {
  id: string;
  username: string;
  passwordHash: string;
  totpSealed: string;
  lastTotpStep: number | null;
  role: string; // checker | admin
  failedLogins: number;
  lockedUntil: string | null;
  disabledAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface StaffSessionsTable {
  id: string;
  staffId: string;
  tokenHash: string;
  createdAt: string;
  expiresAt: string;
}

/** Every look and every decision of a person of the team. Never holds a paper number. */
export interface StaffAuditTable {
  id: string;
  staffId: string;
  action: string;
  subjectType: string;
  subjectId: string;
  createdAt: string;
}

export interface VerificationsTable {
  id: string;
  userId: string;
  level: string; // id | work_ready
  status: string; // pending | approved | rejected | expired | revoked
  paper: string | null;
  numberHash: string | null;
  last3: string | null;
  selfieFileId: string | null;
  idFileId: string | null;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  expiresAt: string | null;
  /** When the "ends soon" reminder was sent (once for each check). */
  remindedAt: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentsTable {
  id: string;
  userId: string;
  kind: string;
  status: string; // added | checked | rejected | expired
  fileId: string | null;
  numberSealed: string | null;
  numberHash: string | null;
  last3: string | null;
  /** YYYY-MM-DD */
  validUntil: string | null;
  checkedAt: string | null;
  checkedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRequestsTable {
  id: string;
  companyId: string;
  jobId: string;
  workerId: string;
  /** JSON text: ["residence_permit","nif"] */
  kinds: string;
  status: string; // pending | allowed | declined | withdrawn
  createdAt: string;
  answeredAt: string | null;
}

/** One yes from the worker for one paper: which paper, which company and job (through the request), until when. */
export interface DocumentSharesTable {
  id: string;
  requestId: string;
  documentId: string;
  showNumber: number;
  expiresAt: string;
  stoppedAt: string | null;
  createdAt: string;
}

/** A look by the company. The row is made when the short link is asked for and counts as a look once it is used. No address is saved. */
export interface DocumentViewsTable {
  id: string;
  shareId: string;
  viewerId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface WorkReferencesTable {
  id: string;
  userId: string;
  workId: string;
  refereeName: string;
  refereeHash: string;
  tokenHash: string;
  status: string; // sent | confirmed | declined | expired
  relation: string | null; // manager | colleague | client
  createdAt: string;
  expiresAt: string;
  answeredAt: string | null;
}

export interface CompanyChecksTable {
  id: string;
  companyId: string;
  kind: string; // nipc | registry | tax | social_security | contact_person | licence
  status: string; // pending | ok | failed | expired | revoked
  codeSealed: string | null;
  licenceNo: string | null;
  fileId: string | null;
  selfieFileId: string | null;
  idFileId: string | null;
  validUntil: string | null;
  submittedAt: string;
  checkedAt: string | null;
  checkedBy: string | null;
  expiresAt: string | null;
  remindedAt: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobRequirementsTable {
  jobId: string;
  /** JSON text: ["residence_permit","nif"] */
  docs: string;
  portuguese: string | null; // basic | good
  updatedAt: string;
}

export interface DB {
  users: UsersTable;
  workHistory: WorkHistoryTable;
  trainings: TrainingsTable;
  cvLinks: CvLinksTable;
  trustPages: TrustPagesTable;
  otpChallenges: OtpChallengesTable;
  sessions: SessionsTable;
  uploads: UploadsTable;
  posts: PostsTable;
  postMedia: PostMediaTable;
  replies: RepliesTable;
  replyMentions: ReplyMentionsTable;
  tags: TagsTable;
  postTags: PostTagsTable;
  reactions: ReactionsTable;
  stories: StoriesTable;
  friendRequests: FriendRequestsTable;
  friendships: FriendshipsTable;
  blocks: BlocksTable;
  reports: ReportsTable;
  groups: GroupsTable;
  groupMembers: GroupMembersTable;
  conversations: ConversationsTable;
  conversationMembers: ConversationMembersTable;
  messages: MessagesTable;
  notifications: NotificationsTable;
  companies: CompaniesTable;
  jobs: JobsTable;
  jobApplications: JobApplicationsTable;
  jobQuestions: JobQuestionsTable;
  jobViews: JobViewsTable;
  services: ServicesTable;
  bookings: BookingsTable;
  cvs: CvsTable;
  privateFiles: PrivateFilesTable;
  staffUsers: StaffUsersTable;
  staffSessions: StaffSessionsTable;
  staffAudit: StaffAuditTable;
  verifications: VerificationsTable;
  documents: DocumentsTable;
  documentRequests: DocumentRequestsTable;
  documentShares: DocumentSharesTable;
  documentViews: DocumentViewsTable;
  workReferences: WorkReferencesTable;
  companyChecks: CompanyChecksTable;
  jobRequirements: JobRequirementsTable;
}
