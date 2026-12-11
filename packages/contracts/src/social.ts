import { z } from 'zod';
import {
  idSchema,
  isoDateSchema,
  mediaUrlSchema,
  reportReasonSchema,
} from './common.js';
import { userBriefSchema } from './users.js';

/* ---------- friends ---------- */

export const friendSchema = z.object({
  user: userBriefSchema,
  online: z.boolean(),
  lastActiveAt: isoDateSchema.nullable(),
});
export type Friend = z.infer<typeof friendSchema>;

export const friendRequestSchema = z.object({
  id: idSchema,
  user: userBriefSchema,
  district: z.string().nullable(),
  mutualCount: z.number().int(),
  createdAt: isoDateSchema,
});
export type FriendRequest = z.infer<typeof friendRequestSchema>;

export const suggestionSchema = z.object({
  user: userBriefSchema,
  district: z.string().nullable(),
  mutualCount: z.number().int(),
  requested: z.boolean(),
  requestId: idSchema.nullable(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export const createFriendRequestBodySchema = z.object({ userId: idSchema });

/* ---------- community groups ---------- */

export const groupKindSchema = z.enum(['city', 'region', 'topic']);
export const groupSchema = z.object({
  id: idSchema,
  slug: z.string(),
  name: z.string(),
  kind: groupKindSchema,
  about: z.string(),
  mark: z.string(),
  tone: z.number().int().min(0).max(5),
  memberCount: z.number().int(),
  joined: z.boolean(),
});
export type Group = z.infer<typeof groupSchema>;

export const groupsQuerySchema = z.object({
  filter: z.enum(['all', 'mine', 'city', 'topic']).default('all'),
  q: z.string().trim().max(40).optional(),
});

/* ---------- chats ---------- */

export const messageTypeSchema = z.enum(['text', 'photo', 'video', 'voice', 'post', 'system']);
export type MessageType = z.infer<typeof messageTypeSchema>;

export const messageSchema = z.object({
  id: idSchema,
  conversationId: idSchema,
  sender: userBriefSchema,
  type: messageTypeSchema,
  text: z.string().nullable(),
  mediaUrl: z.string().nullable(),
  durationSec: z.number().int().nullable(),
  post: z
    .object({
      id: idSchema,
      text: z.string(),
      authorName: z.string(),
      groupName: z.string().nullable(),
      replyCount: z.number().int(),
    })
    .nullable(),
  /** How many other members have read up to this message (only filled for your own messages). */
  seenBy: z.number().int(),
  createdAt: isoDateSchema,
});
export type Message = z.infer<typeof messageSchema>;

export const conversationSchema = z.object({
  id: idSchema,
  kind: z.enum(['direct', 'group']),
  title: z.string(),
  photoUrl: z.string().nullable(),
  /** Up to two members, used to draw the double avatar of a group. */
  preview: z.array(userBriefSchema),
  peer: userBriefSchema.nullable(),
  peerOnline: z.boolean(),
  memberCount: z.number().int(),
  lastMessage: z
    .object({ type: messageTypeSchema, text: z.string().nullable(), senderId: idSchema, senderName: z.string(), createdAt: isoDateSchema })
    .nullable(),
  unreadCount: z.number().int(),
  muted: z.boolean(),
  /** "marketplace" = a chat that started from a job or a service (the two people may not be friends). */
  context: z.enum(['marketplace']).nullable(),
  updatedAt: isoDateSchema,
});
export type Conversation = z.infer<typeof conversationSchema>;

export const chatMemberSchema = z.object({
  user: userBriefSchema,
  role: z.enum(['admin', 'member']),
});
export const chatDetailSchema = conversationSchema.extend({
  members: z.array(chatMemberSchema),
  adminsOnlyEdit: z.boolean(),
  createdBy: userBriefSchema.nullable(),
  viewerRole: z.enum(['admin', 'member']),
});
export type ChatDetail = z.infer<typeof chatDetailSchema>;

export const chatsQuerySchema = z.object({
  filter: z.enum(['all', 'unread', 'groups']).default('all'),
  q: z.string().trim().max(40).optional(),
});

export const createDirectBodySchema = z.object({ userId: idSchema });
export const createGroupBodySchema = z.object({
  name: z.string().trim().min(2).max(60),
  memberIds: z.array(idSchema).min(2).max(100),
  photoUrl: mediaUrlSchema.optional(),
});
export const updateChatBodySchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  photoUrl: mediaUrlSchema.nullable().optional(),
  adminsOnlyEdit: z.boolean().optional(),
});
export const addMembersBodySchema = z.object({ userIds: z.array(idSchema).min(1).max(50) });
export const muteBodySchema = z.object({ muted: z.boolean() });

export const sendMessageBodySchema = z
  .object({
    type: z.enum(['text', 'photo', 'video', 'voice', 'post']),
    text: z.string().trim().max(4000).optional(),
    mediaUrl: mediaUrlSchema.optional(),
    durationSec: z.number().int().min(0).max(600).optional(),
    postId: idSchema.optional(),
  })
  .refine((v) => v.type !== 'text' || (v.text && v.text.length > 0), { message: 'Message text is empty', path: ['text'] })
  .refine((v) => !['photo', 'video', 'voice'].includes(v.type) || !!v.mediaUrl, { message: 'mediaUrl is required', path: ['mediaUrl'] })
  .refine((v) => v.type !== 'post' || !!v.postId, { message: 'postId is required', path: ['postId'] });
export type SendMessageBody = z.infer<typeof sendMessageBodySchema>;

export const messagesQuerySchema = z.object({
  /** Older messages: pass the oldest id you already have. */
  before: z.string().max(64).optional(),
  /** Newer messages (polling): pass the newest id you already have. */
  after: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});
export const markReadBodySchema = z.object({ messageId: idSchema });

/* ---------- notifications ---------- */

export const notificationTypeSchema = z.enum([
  'friend_request',
  'friend_accepted',
  'answer',
  'reply',
  'mention',
  'solution',
  'group_added',
  'story_link',
  'moderation',
  'call',
  // Jobs and Services portals
  'job_application',
  'application_status',
  'job_question',
  'job_answer',
  'service_booking',
  'booking_update',
  // Papers, checks and references (Phases 6 and 7)
  'document_request',
  'check_result',
  'permit_ending',
  'reference_answer',
]);
export const notificationSchema = z.object({
  id: idSchema,
  type: notificationTypeSchema,
  actor: userBriefSchema.nullable(),
  target: z.object({ type: z.string(), id: idSchema }).nullable(),
  data: z.object({
    snippet: z.string().optional(),
    groupName: z.string().optional(),
    count: z.number().int().optional(),
    mutual: z.number().int().optional(),
    /** Job or service title. */
    title: z.string().optional(),
    /** Company name (job news is sent in the name of the company, not of its owner). */
    company: z.string().optional(),
    /** New application or booking status. */
    status: z.string().optional(),
    /** 1 when a "reply" is an answer to a comment of yours (not a new comment on your post). */
    toComment: z.number().int().optional(),
    /** What was checked: "id", "work_ready", or the kind of a company check. Always one of our fixed words, never typed text. */
    kind: z.string().optional(),
    /** The name of a person who is not a user of the app, such as someone who answered a reference request. */
    name: z.string().optional(),
  }),
  read: z.boolean(),
  createdAt: isoDateSchema,
});
export type Notification = z.infer<typeof notificationSchema>;

/* ---------- reports ---------- */

export const reportTargetSchema = z.enum(['post', 'reply', 'user', 'story', 'message', 'chat', 'job', 'service', 'tag', 'company']);
export const createReportBodySchema = z.object({
  targetType: reportTargetSchema,
  targetId: idSchema,
  reason: reportReasonSchema,
  details: z.string().trim().max(500).optional(),
  alsoBlock: z.boolean().default(false),
});
export type CreateReportBody = z.infer<typeof createReportBodySchema>;
export const reportResultSchema = z.object({ ok: z.literal(true), blocked: z.boolean(), authorName: z.string().nullable() });

/* ---------- uploads ---------- */

export const uploadResultSchema = z.object({
  url: z.string(),
  kind: z.enum(['image', 'video', 'audio']),
  bytes: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  /** Whole seconds, measured by the server. Only for videos. */
  durationSec: z.number().int().nullable().optional(),
});
export type UploadResult = z.infer<typeof uploadResultSchema>;
