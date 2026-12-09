import { z } from 'zod';
import { profileLimits } from './constants.js';
import {
  citySchema,
  districtSchema,
  idSchema,
  isoDateSchema,
  langSchema,
  mediaUrlSchema,
  mentionAlertsSchema,
} from './common.js';
import { languageSchema, openToWorkSchema, skillSchema, trustTickSchema, workVisibilitySchema } from './profile.js';

/** The small public card shown next to posts, messages and lists. Never contains a phone number. */
export const userBriefSchema = z.object({
  id: idSchema,
  name: z.string(),
  avatarUrl: z.string().nullable(),
  city: z.string().nullable(),
});
export type UserBrief = z.infer<typeof userBriefSchema>;

export const relationSchema = z.enum(['self', 'friends', 'request_sent', 'request_received', 'none']);
export type Relation = z.infer<typeof relationSchema>;

export const userProfileSchema = userBriefSchema.extend({
  nameBn: z.string().nullable(),
  bio: z.string(),
  district: z.string().nullable(),
  area: z.string().nullable(),
  speaks: z.string().nullable(),
  coverUrl: z.string().nullable(),
  /** The work card (trade, skills, languages). Empty for a stranger when the person keeps it for friends (the default). */
  trade: z.string().nullable(),
  skills: z.array(z.string()),
  languages: z.array(languageSchema),
  /** null when the person is not open to work, or the viewer may not see it. The person always sees their own setting. */
  openToWork: openToWorkSchema.nullable(),
  /** The ticks that were really checked, each with its date. Phone first. Everybody can see this strip: it holds no private data. */
  trust: z.array(trustTickSchema),
  friendCount: z.number().int(),
  groupCount: z.number().int(),
  helpedCount: z.number().int(),
  relation: relationSchema,
  /** Set only when the profile belongs to someone the viewer blocked. */
  blockedByViewer: z.boolean(),
  /** Pending friend request id, so the UI can accept or cancel it. */
  requestId: idSchema.nullable(),
  createdAt: isoDateSchema,
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const meSchema = userProfileSchema.extend({
  uiLang: langSchema,
  /** Who may send me an alert when they mention me in a comment (the mention still shows in the comment). */
  mentionAlerts: mentionAlertsSchema,
  /** false until the user finished "Set up your profile" (name + city). */
  onboarded: z.boolean(),
  /** Who may see my work card: friends (default) or everybody. */
  workVisibility: workVisibilitySchema,
});
export type Me = z.infer<typeof meSchema>;

export const updateMeBodySchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  nameBn: z.string().trim().max(60).nullable().optional(),
  bio: z.string().trim().max(300).optional(),
  city: citySchema.optional(),
  district: districtSchema.nullable().optional(),
  area: z.string().trim().max(40).nullable().optional(),
  speaks: z.string().trim().max(80).nullable().optional(),
  avatarUrl: mediaUrlSchema.nullable().optional(),
  coverUrl: mediaUrlSchema.nullable().optional(),
  uiLang: langSchema.optional(),
  mentionAlerts: mentionAlertsSchema.optional(),
  trade: z.string().trim().min(2).max(40).nullable().optional(),
  skills: z.array(skillSchema).max(profileLimits.skills).optional(),
  languages: z.array(languageSchema).max(profileLimits.languages).optional(),
  openToWork: openToWorkSchema.optional(),
  workVisibility: workVisibilitySchema.optional(),
});
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

export const userSearchQuerySchema = z.object({
  /** At least 2 letters, so nobody can list everybody with one-letter searches. */
  q: z.string().trim().min(2).max(40),
});

export const countersSchema = z.object({
  notifications: z.number().int(),
  chats: z.number().int(),
  friendRequests: z.number().int(),
  /** Unread news about jobs (new applicants, answers, status changes). Drives the dot on the Jobs tab. */
  jobs: z.number().int(),
  /** Unread news about bookings. Drives the dot on the Services tab. */
  services: z.number().int(),
});
export type Counters = z.infer<typeof countersSchema>;
