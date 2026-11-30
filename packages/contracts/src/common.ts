import { z } from 'zod';

/** Every id in the system is a UUIDv7 string (made by the app, never by the database). */
export const idSchema = z.uuid();
export const isoDateSchema = z.string();

export const langSchema = z.enum(['en', 'bn', 'pt']);
export type Lang = z.infer<typeof langSchema>;

/** Fixed lists used by the profile and post forms. The UI translates the labels. */
export const cities = ['Lisbon', 'Porto', 'Algarve', 'Alentejo', 'Setúbal', 'Other'] as const;
export const districts = ['Sylhet', 'Dhaka', 'Chattogram', 'Noakhali', 'Cumilla', 'Other'] as const;
export const topics = ['papers', 'housing', 'health', 'work', 'language', 'other'] as const;
export const reportReasons = ['job', 'fee', 'scam', 'hate', 'false', 'other'] as const;
export const storyColors = ['green', 'coral', 'blue'] as const;

export const citySchema = z.enum(cities);
export const districtSchema = z.enum(districts);
export const topicSchema = z.enum(topics);
export const reportReasonSchema = z.enum(reportReasons);
export const storyColorSchema = z.enum(storyColors);

/**
 * A media URL is accepted ONLY if it points to a file we stored ourselves.
 * This blocks tracking pixels, javascript: URLs and hot-linked content.
 */
export const mediaUrlRegex = /^\/uploads\/[a-f0-9]{32}\.(webp|jpg|png|mp4|webm|m4a|ogg)$/;
export const mediaUrlSchema = z.string().max(80).regex(mediaUrlRegex, 'Must be an uploaded file');

export const pageQuerySchema = z.object({
  cursor: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const idParamsSchema = z.object({ id: idSchema });

export const errorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

export const okSchema = z.object({ ok: z.literal(true) });
