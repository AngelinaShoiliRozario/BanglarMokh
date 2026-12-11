import { z } from 'zod';
import { cvLangs, cvLinkDays, languageLevels, openToWorkAudiences, trainingKinds, trustLevels, workVisibilities } from './constants.js';
import { idSchema, isoDateSchema } from './common.js';

/* ============================================================================================
 * The profile is the CV, and the CV is made from the profile (Change 6).
 * The person types each thing once. Papers stay private (see the document schemas, not in this file).
 * ========================================================================================== */

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** "2026-03" (a month). */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM');
/** "2026-03-15" (a real calendar day). */
export const dayTextSchema = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00.000Z`).toISOString().slice(0, 10) === v, 'Use a real date like 2026-03-15');

export const languageLevelSchema = z.enum(languageLevels);
export const languageSchema = z.object({ name: text(2, 24), level: languageLevelSchema });
export type LanguageSkill = z.infer<typeof languageSchema>;

/** A skill is a short word or two ("Cooking", "Forklift"). It is shown as a small tag. */
export const skillSchema = text(2, 30);

export const openToWorkAudienceSchema = z.enum(openToWorkAudiences);
export const openToWorkSchema = z.object({ on: z.boolean(), from: dayTextSchema.nullable(), audience: openToWorkAudienceSchema });
export type OpenToWork = z.infer<typeof openToWorkSchema>;

export const workVisibilitySchema = z.enum(workVisibilities);
export type WorkVisibility = z.infer<typeof workVisibilitySchema>;

/** One tick on the trust strip. `at` is the day the check was made: a tick always shows its date. */
export const trustLevelSchema = z.enum(trustLevels);
export const trustTickSchema = z.object({ level: trustLevelSchema, at: isoDateSchema });
export type TrustTick = z.infer<typeof trustTickSchema>;

/* ---------- work history and training ---------- */

export const workEntrySchema = z.object({
  id: idSchema,
  title: z.string(),
  employer: z.string(),
  city: z.string(),
  startMonth: z.string(),
  /** null = the person still works there. */
  endMonth: z.string().nullable(),
  /** true when the employer confirmed this job (needs the "references" switch to be on). */
  confirmed: z.boolean(),
});
export type WorkEntry = z.infer<typeof workEntrySchema>;

export const workEntryBodySchema = z
  .object({
    title: text(2, 60),
    employer: text(2, 60),
    city: text(0, 40).default(''),
    startMonth: monthSchema,
    endMonth: monthSchema.nullable().default(null),
  })
  .refine((v) => v.endMonth === null || v.endMonth >= v.startMonth, { message: 'The end must not be before the start', path: ['endMonth'] });
export type WorkEntryBody = z.infer<typeof workEntryBodySchema>;

export const trainingSchema = z.object({
  id: idSchema,
  kind: z.enum(trainingKinds),
  title: z.string(),
  issuer: z.string(),
  year: z.number().int().nullable(),
  validUntil: z.string().nullable(),
});
export type Training = z.infer<typeof trainingSchema>;

export const trainingBodySchema = z.object({
  kind: z.enum(trainingKinds),
  title: text(2, 60),
  issuer: text(0, 60).default(''),
  year: z.number().int().min(1970).max(2100).nullable().default(null),
  validUntil: dayTextSchema.nullable().default(null),
});
export type TrainingBody = z.infer<typeof trainingBodySchema>;

export const workCardSchema = z.object({ history: z.array(workEntrySchema), training: z.array(trainingSchema) });
export type WorkCard = z.infer<typeof workCardSchema>;

/* ---------- the CV ---------- */

export const cvLangSchema = z.enum(cvLangs);
export type CvLang = z.infer<typeof cvLangSchema>;

/** The same rule as the old CV phone box: numbers, spaces, brackets, dashes and a + at the start. */
export const contactPhoneSchema = z
  .string()
  .trim()
  .min(6)
  .max(20)
  .regex(/^\+?[0-9 ()-]{6,20}$/, 'Use only numbers, spaces and +');

/** What goes on the paper. Used by the preview, the print and the private link. */
export const cvDocumentSchema = z.object({
  lang: cvLangSchema,
  name: z.string(),
  nameBn: z.string().nullable(),
  trade: z.string().nullable(),
  city: z.string().nullable(),
  about: z.string(),
  /** Only when the person chose "show my photo". */
  photoUrl: z.string().nullable(),
  /** null = hidden. The paper then says "Contact through BanglarMokh". */
  phone: z.string().nullable(),
  languages: z.array(languageSchema),
  skills: z.array(z.string()),
  history: z.array(workEntrySchema.omit({ id: true })),
  training: z.array(trainingSchema.omit({ id: true })),
  /** The checked ticks, only when the person chose "show the tick". */
  ticks: z.array(trustTickSchema),
  /** The code in the QR. null when the ticks are not shown. */
  trustCode: z.string().nullable(),
  generatedAt: isoDateSchema,
});
export type CvDocument = z.infer<typeof cvDocumentSchema>;

export const cvDocumentQuerySchema = z.object({
  lang: cvLangSchema.default('pt'),
  photo: z.enum(['0', '1']).default('0'),
  tick: z.enum(['0', '1']).default('1'),
});

export const createCvLinkBodySchema = z.object({
  lang: cvLangSchema,
  days: z.union([z.literal(cvLinkDays[0]), z.literal(cvLinkDays[1]), z.literal(cvLinkDays[2])]),
  showPhoto: z.boolean(),
  showTick: z.boolean(),
  /** The number to show on the paper. null = hidden (the default). */
  phone: contactPhoneSchema.nullable().default(null),
});
export type CreateCvLinkBody = z.infer<typeof createCvLinkBodySchema>;

export const cvLinkSchema = z.object({
  id: idSchema,
  lang: cvLangSchema,
  showPhoto: z.boolean(),
  showTick: z.boolean(),
  showPhone: z.boolean(),
  createdAt: isoDateSchema,
  expiresAt: isoDateSchema,
  /** How many times the link was opened. The address of the opener is never saved. */
  opens: z.number().int(),
  /** false after "Stop sharing" or when the time is over. */
  active: z.boolean(),
});
export type CvLink = z.infer<typeof cvLinkSchema>;

/** The secret part of the address is sent ONCE, when the link is made. Only its hash is kept. */
export const createdCvLinkSchema = z.object({ link: cvLinkSchema, token: z.string() });
export type CreatedCvLink = z.infer<typeof createdCvLinkSchema>;
export const cvLinksResultSchema = z.object({ items: z.array(cvLinkSchema) });

export const cvTokenParamsSchema = z.object({ token: z.string().min(20).max(64).regex(/^[A-Za-z0-9_-]+$/) });
export const trustCodeParamsSchema = z.object({ code: z.string().min(20).max(64).regex(/^[A-Za-z0-9_-]+$/) });

/** The small page the QR opens: only the name and the ticks with their dates. It never shows papers. */
export const trustPageSchema = z.object({ name: z.string(), ticks: z.array(trustTickSchema) });
export type TrustPage = z.infer<typeof trustPageSchema>;

/** Which switches are on. The web app asks once; the server decides. */
export const featuresSchema = z.object({
  /** Levels 2 and 3 (ID and work-ready) with a person who checks. */
  verification: z.boolean(),
  /** The private document box and the "document request" from companies. */
  privateDocuments: z.boolean(),
  /** The company and agency checklist, licence check and fee promise. */
  companyChecks: z.boolean(),
  /** References and "employer confirmed" work history (level 4). */
  references: z.boolean(),
});
export type Features = z.infer<typeof featuresSchema>;
