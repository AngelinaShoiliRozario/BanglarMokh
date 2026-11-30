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
  createdAt: string;
}

export interface PostsTable {
  id: string;
  authorId: string;
  kind: string; // post | help
  text: string;
  topic: string | null;
  audience: string; // public | friends | group
  groupId: string | null;
  city: string | null;
  mediaType: string | null; // image | video
  mediaUrl: string | null;
  mediaDurationSec: number | null;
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

export interface RepliesTable {
  id: string;
  postId: string;
  authorId: string;
  text: string;
  helpfulCount: number;
  status: string;
  createdAt: string;
  deletedAt: string | null;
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

export interface DB {
  users: UsersTable;
  otpChallenges: OtpChallengesTable;
  sessions: SessionsTable;
  uploads: UploadsTable;
  posts: PostsTable;
  replies: RepliesTable;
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
}
