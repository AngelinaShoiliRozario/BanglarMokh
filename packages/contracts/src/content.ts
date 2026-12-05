import { z } from 'zod';
import {
  idSchema,
  isoDateSchema,
  mediaUrlSchema,
  storyColorSchema,
  topicSchema,
} from './common.js';
import { userBriefSchema } from './users.js';

/* ---------- posts ---------- */

export const postKindSchema = z.enum(['post', 'help']);
export const audienceSchema = z.enum(['public', 'friends', 'group']);
export type Audience = z.infer<typeof audienceSchema>;

export const mediaSchema = z.object({
  type: z.enum(['image', 'video']),
  url: z.string(),
  durationSec: z.number().int().nullable(),
});
export type Media = z.infer<typeof mediaSchema>;

export const postSchema = z.object({
  id: idSchema,
  kind: postKindSchema,
  text: z.string(),
  topic: topicSchema.nullable(),
  audience: audienceSchema,
  group: z.object({ id: idSchema, name: z.string() }).nullable(),
  city: z.string().nullable(),
  author: userBriefSchema,
  media: mediaSchema.nullable(),
  likeCount: z.number().int(),
  replyCount: z.number().int(),
  shareCount: z.number().int(),
  viewCount: z.number().int(),
  solved: z.boolean(),
  /** The accepted answer, shown under solved questions in the feed. */
  solution: z.object({ id: idSchema, text: z.string(), author: userBriefSchema }).nullable(),
  viewer: z.object({ liked: z.boolean(), saved: z.boolean(), following: z.boolean() }),
  createdAt: isoDateSchema,
});
export type Post = z.infer<typeof postSchema>;

export const createPostBodySchema = z
  .object({
    kind: postKindSchema,
    text: z.string().trim().min(1).max(2000),
    topic: topicSchema.optional(),
    audience: audienceSchema,
    groupId: idSchema.optional(),
    media: z
      .object({
        type: z.enum(['image', 'video']),
        url: mediaUrlSchema,
        durationSec: z.number().int().min(0).max(3600).optional(),
      })
      .optional(),
  })
  .refine((v) => v.audience !== 'group' || !!v.groupId, { message: 'groupId is required for group posts', path: ['groupId'] })
  .refine((v) => v.kind !== 'help' || !!v.topic, { message: 'topic is required for help posts', path: ['topic'] });
export type CreatePostBody = z.infer<typeof createPostBodySchema>;

export const feedQuerySchema = z.object({
  cursor: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  kind: postKindSchema.optional(),
  topic: topicSchema.optional(),
  /** "video" shows only posts that have a video (the Videos chip). */
  media: z.enum(['video']).optional(),
});

/* ---------- replies (comments on posts, answers on questions) ---------- */

export const replySchema = z.object({
  id: idSchema,
  postId: idSchema,
  author: userBriefSchema,
  text: z.string(),
  helpfulCount: z.number().int(),
  viewerHelpful: z.boolean(),
  isSolution: z.boolean(),
  createdAt: isoDateSchema,
});
export type Reply = z.infer<typeof replySchema>;

export const createReplyBodySchema = z.object({ text: z.string().trim().min(1).max(1000) });
export const markSolutionBodySchema = z.object({ replyId: idSchema });

/* ---------- stories ---------- */

const httpsLinkSchema = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.');
    } catch {
      return false;
    }
  }, 'Link must be a full https address');

export const storySchema = z.object({
  id: idSchema,
  author: userBriefSchema,
  mediaUrl: z.string().nullable(),
  bgColor: storyColorSchema.nullable(),
  caption: z.string(),
  link: z.object({ url: z.string(), title: z.string() }).nullable(),
  audience: z.enum(['friends', 'public']),
  createdAt: isoDateSchema,
  expiresAt: isoDateSchema,
  viewer: z.object({ seen: z.boolean(), liked: z.boolean() }),
});
export type Story = z.infer<typeof storySchema>;

export const storyRailItemSchema = z.object({
  author: userBriefSchema,
  count: z.number().int(),
  hasUnseen: z.boolean(),
  latestAt: isoDateSchema,
  /** What the newest story of this person looks like: the small card on the home screen shows it. */
  preview: z.object({ mediaUrl: z.string().nullable(), bgColor: storyColorSchema.nullable(), caption: z.string() }),
});
export type StoryRailItem = z.infer<typeof storyRailItemSchema>;

export const createStoryBodySchema = z
  .object({
    mediaUrl: mediaUrlSchema.optional(),
    bgColor: storyColorSchema.optional(),
    caption: z.string().trim().max(140).default(''),
    link: z.object({ url: httpsLinkSchema, title: z.string().trim().max(60).default('') }).optional(),
    audience: z.enum(['friends', 'public']).default('friends'),
  })
  .refine((v) => !!v.mediaUrl || !!v.bgColor, { message: 'Add a photo or choose a colour', path: ['mediaUrl'] });
export type CreateStoryBody = z.infer<typeof createStoryBodySchema>;
