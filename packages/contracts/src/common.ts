import { z } from 'zod';
import { cities, districts, langs, mediaUrlRegex, mentionAlertChoices, reportReasons, storyColors, topics } from './constants.js';
import { checkTag, maxTagLength } from './tags.js';

/** Everything in constants.ts is also available from the main entry point. */
export * from './constants.js';

/** Every id in the system is a UUIDv7 string (made by the app, never by the database). */
export const idSchema = z.uuid();
export const isoDateSchema = z.string();

export const langSchema = z.enum(langs);
export type Lang = z.infer<typeof langSchema>;

export const citySchema = z.enum(cities);
export const districtSchema = z.enum(districts);
export const topicSchema = z.enum(topics);
export const reportReasonSchema = z.enum(reportReasons);
export const storyColorSchema = z.enum(storyColors);
export const mentionAlertsSchema = z.enum(mentionAlertChoices);

/**
 * A tag as the phone sends it: "#Room", "room" or "ঘর". It is checked with the one shared rule (tags.ts) and the server turns it into its
 * standard name. (The report's rule: 2 to 30 letters, vowel signs, digits and "_"; never 7 digits in a row; never an "@"; no blocked word.)
 */
export const tagInputSchema = z
  .string()
  .trim()
  .max(maxTagLength + 1) // the "#" in front
  .refine((v) => checkTag(v).ok, 'This is not a usable tag');
/** A tag as the server shows it: its standard name (used in links and searches) and the label as it was first written. */
export const tagInfoSchema = z.object({ name: z.string(), label: z.string() });
export type TagInfo = z.infer<typeof tagInfoSchema>;
export type MentionAlerts = z.infer<typeof mentionAlertsSchema>;

/** Media URLs must match mediaUrlRegex (see constants.ts): only files we stored ourselves. */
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
