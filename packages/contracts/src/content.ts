import { z } from 'zod';
import {
  idSchema,
  isoDateSchema,
  mediaUrlSchema,
  storyColorSchema,
  tagInfoSchema,
  tagInputSchema,
  topicSchema,
} from './common.js';
import { maxPostImages } from './constants.js';
import { maxMentions } from './mentions.js';
import { checkTag, findTags, maxTags } from './tags.js';
import { userBriefSchema } from './users.js';

/* ---------- posts ---------- */

export const postKindSchema = z.enum(['post', 'help']);
export const audienceSchema = z.enum(['public', 'friends', 'group']);
export type Audience = z.infer<typeof audienceSchema>;

/**
 * One picture or video of a post. `width` and `height` are the size of the stored picture (the server measures it, the client
 * cannot choose it). They let the app choose a photo-grid layout and reserve the space before the picture has loaded.
 * `durationSec` is the length of a video, measured by the server too. All of these are null for very old files that were
 * uploaded before the server measured them (a one-time script fills in the old videos).
 */
export const mediaSchema = z.object({
  type: z.enum(['image', 'video']),
  url: z.string(),
  durationSec: z.number().int().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
});
export type Media = z.infer<typeof mediaSchema>;

export const postSchema = z.object({
  id: idSchema,
  kind: postKindSchema,
  text: z.string(),
  /** The old fixed topic. Kept for now so old links and old apps keep working; the tags below replace it. */
  topic: topicSchema.nullable(),
  /** Up to 5 tags, in the order they were written. A tag that staff hid is left out. */
  tags: z.array(tagInfoSchema),
  audience: audienceSchema,
  group: z.object({ id: idSchema, name: z.string() }).nullable(),
  city: z.string().nullable(),
  author: userBriefSchema,
  /** In the order the author chose. Empty for a text-only post. Either up to ten pictures, or one video. */
  media: z.array(mediaSchema),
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

/** Every different tag of a new post: the typed ones, then the ones inside the text, then the old topic. */
function allTagNames(v: { text: string; tags?: string[] | undefined; topic?: string | undefined }): string[] {
  const typed = (v.tags ?? []).map((t) => checkTag(t)).flatMap((c) => (c.ok ? [c.name] : []));
  return [...new Set([...typed, ...findTags(v.text), ...(v.topic ? [v.topic] : [])])];
}

export const createPostBodySchema = z
  .object({
    kind: postKindSchema,
    // Words may be empty only for a normal post that has a photo or a video (see the refine below).
    text: z.string().trim().max(2000),
    /** The old fixed topic (old apps). It becomes a tag with the same word. */
    topic: topicSchema.optional(),
    /** Up to 5 tags. Tags written inside the text (#room) count too: the server reads them from the text with the same rule. */
    tags: z.array(tagInputSchema).max(maxTags).optional(),
    audience: audienceSchema,
    groupId: idSchema.optional(),
    media: z
      .array(
        z.object({
          type: z.enum(['image', 'video']),
          url: mediaUrlSchema,
          durationSec: z.number().int().min(0).max(3600).optional(),
        }),
      )
      .max(maxPostImages)
      .optional(),
  })
  // Like Facebook: a photo or a video can be posted without words. A question for help always needs words.
  .refine((v) => v.text.length > 0 || (v.kind === 'post' && (v.media?.length ?? 0) > 0), { message: 'Write something, or add a photo or a video', path: ['text'] })
  .refine((v) => v.audience !== 'group' || !!v.groupId, { message: 'groupId is required for group posts', path: ['groupId'] })
  // All the tags of the post: the typed ones, the ones written in the text, and the old topic.
  .refine((v) => allTagNames(v).length <= maxTags, { message: 'A post can have up to 5 tags', path: ['tags'] })
  // A question for help needs at least one tag, so helpers can find it.
  .refine((v) => v.kind !== 'help' || allTagNames(v).length > 0, { message: 'Add at least one tag, so helpers can find your question', path: ['tags'] })
  // One video, or pictures. Never both, never two videos, never the same file twice.
  .refine((v) => !v.media || v.media.filter((m) => m.type === 'video').length === 0 || v.media.length === 1, {
    message: 'A post can have up to 10 photos or one video, not both',
    path: ['media'],
  })
  .refine((v) => !v.media || new Set(v.media.map((m) => m.url)).size === v.media.length, { message: 'The same file was added twice', path: ['media'] });
export type CreatePostBody = z.infer<typeof createPostBodySchema>;

export const feedQuerySchema = z.object({
  cursor: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  kind: postKindSchema.optional(),
  /** The old fixed topic. Old links like ?topic=housing keep working: they become the tag with the same word. */
  topic: topicSchema.optional(),
  /** Only posts with this tag ("#room" or "room"). */
  tag: tagInputSchema.optional(),
  /** "video" shows only posts that have a video (the Videos chip). */
  media: z.enum(['video']).optional(),
});

/* ---------- replies (comments on posts, answers on questions) ---------- */

/**
 * One @mention in a comment: which person, and where "@Name" sits in the text (see mentions.ts for how places are counted).
 * The phone sends this list; the server checks every item and keeps only the true ones.
 */
export const replyMentionSchema = z.object({
  userId: idSchema,
  start: z.number().int().min(0).max(1000),
  /** The "@" is included. A name has 2 to 60 letters, so 3 to 61. */
  length: z.number().int().min(3).max(61),
});
export type ReplyMention = z.infer<typeof replyMentionSchema>;

export const replySchema = z.object({
  id: idSchema,
  postId: idSchema,
  author: userBriefSchema,
  text: z.string(),
  /** The people mentioned in the text, in text order. Everything else in the text is plain text. */
  mentions: z.array(replyMentionSchema),
  helpfulCount: z.number().int(),
  viewerHelpful: z.boolean(),
  isSolution: z.boolean(),
  /** The comment this one answers. null for a comment written directly under the post. */
  parentId: idSchema.nullable(),
  /** 0 = under the post, 1 = a reply to a comment, 2 = a reply to a reply. Never deeper (see maxReplyDepth). */
  depth: z.number().int().min(0),
  createdAt: isoDateSchema,
});
export type Reply = z.infer<typeof replySchema>;

export const createReplyBodySchema = z.object({
  text: z.string().trim().min(1).max(1000),
  /** The comment you are answering. Leave it out to comment on the post itself. */
  parentId: idSchema.optional(),
  /** Up to 5 mentions. Places count on the text AFTER trimming (the server trims). */
  mentions: z.array(replyMentionSchema).max(maxMentions).optional(),
});
export type CreateReplyBody = z.infer<typeof createReplyBodySchema>;
export const markSolutionBodySchema = z.object({ replyId: idSchema });

/** What the person has typed after "@". Empty means "just the @": the list then shows the best people to mention. */
export const mentionSuggestionsQuerySchema = z.object({ q: z.string().trim().max(30).default('') });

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
