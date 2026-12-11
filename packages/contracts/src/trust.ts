import { z } from 'zod';
import {
  companyCheckKinds,
  companyCheckStatuses,
  companyKinds,
  documentKinds,
  documentRequestStatuses,
  documentStatuses,
  idPaperKinds,
  isValidPtNiss,
  isValidPtTaxId,
  portugueseNeeds,
  referenceRelations,
  referenceStatuses,
  shareDays,
  staffRoles,
  verificationLevels,
  verificationStatuses,
} from './constants.js';
import { countrySchema } from './auth.js';
import { idSchema, isoDateSchema } from './common.js';
import { dayTextSchema, monthSchema } from './profile.js';

/* ============================================================================================
 * Verification, private papers, company checks and references (Phases 6 and 7).
 * Every part here is switched OFF until the people and the legal papers around it are ready.
 * Rules that the shapes below enforce: a paper is never sent as a public link, a number is never
 * shown in full by default, and a tick always comes with the date of the check.
 * ========================================================================================== */

/** The number on a paper: letters, digits, spaces and a few marks. Never shown in full: only the last 3 characters. */
export const paperNumberSchema = z
  .string()
  .trim()
  .min(4)
  .max(30)
  .regex(/^[A-Za-z0-9 .\-/]+$/, 'Use only letters, numbers, spaces and -');

export const documentKindSchema = z.enum(documentKinds);
export type DocumentKind = z.infer<typeof documentKindSchema>;
export const documentStatusSchema = z.enum(documentStatuses);

/* ---------- the private box (the vault) ---------- */

/** The answer after a photo of a paper was saved. Only an id: the photo cannot be read back by anybody except through a share or a check. */
export const privateFileResultSchema = z.object({ id: idSchema });

export const createDocumentBodySchema = z
  .object({
    kind: documentKindSchema,
    /** The photo, saved first with POST /v1/private-files. */
    fileId: idSchema.nullable().default(null),
    /** The number on the paper. Needed for a NIF and a NISS. It is locked on the server. */
    number: paperNumberSchema.nullable().default(null),
    /** The last day the paper is good (the residence permit has one). */
    validUntil: dayTextSchema.nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'nif') {
      if (!v.number || !isValidPtTaxId(v.number)) ctx.addIssue({ code: 'custom', path: ['number'], message: 'This NIF is not correct. Check the 9 digits.' });
    } else if (v.kind === 'niss') {
      if (!v.number || !isValidPtNiss(v.number)) ctx.addIssue({ code: 'custom', path: ['number'], message: 'This NISS is not correct. Check the 11 digits.' });
    } else if (!v.fileId) {
      ctx.addIssue({ code: 'custom', path: ['fileId'], message: 'Add a photo of the paper' });
    }
    if (v.kind === 'residence_permit' && !v.validUntil) ctx.addIssue({ code: 'custom', path: ['validUntil'], message: 'Write the last day of the permit' });
  });
export type CreateDocumentBody = z.infer<typeof createDocumentBodySchema>;

/** A new photo and a new last day for a paper that has an end date (the permit is renewed). The old photo is deleted. */
export const renewDocumentBodySchema = z.object({
  fileId: idSchema,
  validUntil: dayTextSchema,
});
export type RenewDocumentBody = z.infer<typeof renewDocumentBodySchema>;

export const documentSchema = z.object({
  id: idSchema,
  kind: documentKindSchema,
  status: documentStatusSchema,
  /** The last 3 characters of the number. The full number is never sent to the phone. */
  last3: z.string().nullable(),
  validUntil: dayTextSchema.nullable(),
  hasFile: z.boolean(),
  /** The day a person of the team looked at it. null = not checked. */
  checkedAt: isoDateSchema.nullable(),
  createdAt: isoDateSchema,
});
export type VaultDocument = z.infer<typeof documentSchema>;
export const documentsResultSchema = z.object({ items: z.array(documentSchema) });

/* ---------- a company asks, the worker decides ---------- */

export const requestStatusSchema = z.enum(documentRequestStatuses);
export const shareDaysSchema = z.union([z.literal(shareDays[0]), z.literal(shareDays[1]), z.literal(shareDays[2])]);

export const createDocumentRequestBodySchema = z.object({
  jobId: idSchema,
  workerId: idSchema,
  /** Only papers that the job lists as needed. */
  kinds: z.array(documentKindSchema).min(1).max(6),
});

export const allowRequestBodySchema = z.object({
  /** The papers the worker ticked (a part of what was asked). */
  kinds: z.array(documentKindSchema).min(1).max(6),
  days: shareDaysSchema,
  /** "Show the number": without it a company sees only the last 3 characters of a NIF or NISS. */
  showNumbers: z.boolean().default(false),
});

export const documentRequestSchema = z.object({
  id: idSchema,
  status: requestStatusSchema,
  kinds: z.array(documentKindSchema),
  company: z.object({ id: idSchema, name: z.string(), verified: z.boolean() }),
  job: z.object({ id: idSchema, title: z.string() }),
  createdAt: isoDateSchema,
  answeredAt: isoDateSchema.nullable(),
  /** When allowed: the papers that were shared, until when, and whether the worker stopped it. */
  shared: z.array(documentKindSchema),
  expiresAt: isoDateSchema.nullable(),
  stoppedAt: isoDateSchema.nullable(),
  /** The log the worker can read: every time somebody of the company looked at a paper. Never the address of the viewer. */
  views: z.array(z.object({ kind: documentKindSchema, at: isoDateSchema })),
});
export type DocumentRequest = z.infer<typeof documentRequestSchema>;
export const documentRequestsResultSchema = z.object({ items: z.array(documentRequestSchema) });

/** What the company sees: the papers the worker allowed, with their status. Not the files. */
export const sharedDocumentSchema = z.object({
  shareId: idSchema,
  kind: documentKindSchema,
  status: documentStatusSchema,
  last3: z.string().nullable(),
  validUntil: dayTextSchema.nullable(),
  checkedAt: isoDateSchema.nullable(),
  /** There is a marked copy to look at (a photo, or a number the worker agreed to show). */
  canView: z.boolean(),
  numberShown: z.boolean(),
});
export const sharedBundleSchema = z.object({
  requestId: idSchema,
  worker: z.object({ id: idSchema, name: z.string(), avatarUrl: z.string().nullable() }),
  job: z.object({ id: idSchema, title: z.string() }),
  expiresAt: isoDateSchema,
  items: z.array(sharedDocumentSchema),
});
export const sharedBundlesResultSchema = z.object({ items: z.array(sharedBundleSchema) });

/** What a company may do with one request it sent. */
export const companyRequestSchema = z.object({
  id: idSchema,
  status: requestStatusSchema,
  kinds: z.array(documentKindSchema),
  worker: z.object({ id: idSchema, name: z.string() }),
  job: z.object({ id: idSchema, title: z.string() }),
  createdAt: isoDateSchema,
});
export const companyRequestsResultSchema = z.object({ items: z.array(companyRequestSchema) });

/** A link that works a few minutes and only for the person who asked for it. */
export const viewLinkSchema = z.object({ token: z.string(), expiresAt: isoDateSchema });
export type ViewLink = z.infer<typeof viewLinkSchema>;
export const viewTokenParamsSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{30,64}$/) });

/* ---------- verification: ID check (level 2) and Work-ready (level 3) ---------- */

export const verificationLevelSchema = z.enum(verificationLevels);
export type VerificationLevel = z.infer<typeof verificationLevelSchema>;
export const verificationStatusSchema = z.enum(verificationStatuses);
export const levelStatusSchema = z.enum(['none', ...verificationStatuses]);

export const idPaperKindSchema = z.enum(idPaperKinds);

export const submitIdBodySchema = z.object({
  paper: idPaperKindSchema,
  /** The number on the paper. The server keeps only a keyed hash and the last 3 characters. */
  number: paperNumberSchema,
  /** The selfie and the photo of the paper, saved first with POST /v1/private-files?purpose=check. */
  selfieFileId: idSchema,
  idFileId: idSchema,
});

export const levelStateSchema = z.object({
  status: levelStatusSchema,
  /** The day a person of the team decided. */
  checkedAt: isoDateSchema.nullable(),
  /** The day the check runs out (the end of the permit). After that the tick is gone until a new check. */
  expiresAt: isoDateSchema.nullable(),
  last3: z.string().nullable(),
  /** A short reason, when the check was not accepted. */
  note: z.string().nullable(),
  /** A newer request is waiting for a checker while this tick still counts (a renewal). The tick does not disappear while it waits. */
  renewing: z.boolean(),
});

export type LevelState = z.infer<typeof levelStateSchema>;

export const myVerificationSchema = z.object({
  phone: z.object({ at: isoDateSchema }),
  id: levelStateSchema,
  workReady: levelStateSchema,
  /** "Work-ready: 3 of 4 done": the ID check, the residence permit, the NIF and the NISS. */
  workReadyProgress: z.object({
    done: z.number().int(),
    total: z.number().int(),
    items: z.array(z.object({ key: z.enum(['id', 'residence_permit', 'nif', 'niss']), done: z.boolean() })),
  }),
  references: z.object({ confirmed: z.number().int(), needed: z.number().int() }),
  /** The residence permit ends soon (within 90 days): the person is asked for a new check. */
  permitEndsSoon: z.boolean(),
});
export type MyVerification = z.infer<typeof myVerificationSchema>;

/* ---------- the staff screen (checkers) ---------- */

export const staffRoleSchema = z.enum(staffRoles);

export const staffLoginBodySchema = z.object({
  username: z.string().trim().min(3).max(40),
  password: z.string().min(8).max(200),
  /** The 6 digits of the authenticator app. */
  code: z.string().regex(/^\d{6}$/, 'The code has 6 digits'),
});

export const staffSessionSchema = z.object({
  token: z.string(),
  expiresAt: isoDateSchema,
  name: z.string(),
  role: staffRoleSchema,
});

export const staffItemKindSchema = z.enum(['verification', 'company_check', 'suspension']);
export type StaffItemKind = z.infer<typeof staffItemKindSchema>;

export const staffQueueItemSchema = z.object({
  kind: staffItemKindSchema,
  id: idSchema,
  /** The level (id, work_ready) or the check (registry, tax ...). */
  what: z.string(),
  subject: z.string(),
  submittedAt: isoDateSchema,
  /** Warnings for the checker, for example "the same number is on another account". */
  warnings: z.array(z.string()),
});
export const staffQueueSchema = z.object({ items: z.array(staffQueueItemSchema) });

export const staffFileSchema = z.object({ id: idSchema, label: z.string() });

export const staffDetailSchema = z.object({
  kind: staffItemKindSchema,
  id: idSchema,
  what: z.string(),
  subject: z.object({ id: idSchema, name: z.string() }),
  status: z.string(),
  last3: z.string().nullable(),
  /** Text the person typed for the check (for example the licence number). Never a document number. */
  reference: z.string().nullable(),
  /** The registry access code, unlocked for the checker (company checks only). */
  accessCode: z.string().nullable(),
  warnings: z.array(z.string()),
  files: z.array(staffFileSchema),
  papers: z.array(z.object({ kind: documentKindSchema, last3: z.string().nullable(), validUntil: dayTextSchema.nullable(), fileId: idSchema.nullable() })),
  submittedAt: isoDateSchema,
});
export type StaffDetail = z.infer<typeof staffDetailSchema>;

export const staffItemParamsSchema = z.object({ kind: staffItemKindSchema, id: idSchema });
export const staffFileParamsSchema = z.object({ kind: staffItemKindSchema, id: idSchema, fileId: idSchema });

export const staffDecisionBodySchema = z.object({
  decision: z.enum(['approve', 'reject']),
  /** The last day of the paper the checker read: the residence permit ("Work-ready") or the tax and social security papers of a company. */
  validUntil: dayTextSchema.optional(),
  /** The reason. It is written for the person, so it is required when a check is refused. */
  note: z.string().trim().max(300).default(''),
});

export type StaffDecisionBody = z.infer<typeof staffDecisionBodySchema>;

/** Take back a tick or a company check that turned out to be false. The note stays, for the team only. */
export const staffRevokeBodySchema = z.object({ note: z.string().trim().min(5).max(300) });
export type StaffRevokeBody = z.infer<typeof staffRevokeBodySchema>;

/** The log of what the team looked at and decided (the admin reads it), and the list of accounts (reviewed every month). */
export const staffAuditSchema = z.object({
  items: z.array(z.object({ at: isoDateSchema, staff: z.string(), action: z.string(), subjectType: z.string(), subjectId: z.string() })),
});
export const staffTeamSchema = z.object({
  items: z.array(z.object({ username: z.string(), role: staffRoleSchema, disabled: z.boolean(), lastLoginAt: isoDateSchema.nullable(), createdAt: isoDateSchema })),
});

/* ---------- company and agency checks (Phase 7) ---------- */

export const companyKindSchema = z.enum(companyKinds);
export const companyCheckKindSchema = z.enum(companyCheckKinds);
export const companyCheckStatusSchema = z.enum(companyCheckStatuses);
export type CompanyCheckKind = z.infer<typeof companyCheckKindSchema>;

export const companyCheckSchema = z.object({
  kind: companyCheckKindSchema,
  status: companyCheckStatusSchema,
  checkedAt: isoDateSchema.nullable(),
  expiresAt: isoDateSchema.nullable(),
  /** What the checker asked the company to fix. Only for a check that was refused; empty otherwise. */
  note: z.string(),
});

export const myCompanyChecksSchema = z.object({
  kind: companyKindSchema,
  items: z.array(companyCheckSchema),
  /** true when every check of the list is OK and none ran out: then the company shows "Verified". */
  complete: z.boolean(),
  verified: z.boolean(),
  suspended: z.boolean(),
  licenceNo: z.string().nullable(),
});
export type MyCompanyChecks = z.infer<typeof myCompanyChecksSchema>;

/** The access code of the "certidão permanente" looks like 1234-1234-1234. */
export const registryCodeSchema = z.string().trim().regex(/^\d{4}-\d{4}-\d{4}$/, 'Write the code like 1234-1234-1234');
export const licenceNoSchema = z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9 ./-]+$/, 'Use only letters, numbers and - . /');

export const submitCompanyCheckBodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('nipc') }),
  z.object({ kind: z.literal('registry'), code: registryCodeSchema }),
  z.object({ kind: z.literal('tax'), fileId: idSchema, validUntil: dayTextSchema }),
  z.object({ kind: z.literal('social_security'), fileId: idSchema, validUntil: dayTextSchema }),
  /** The owner or manager sends a selfie and a photo of an ID. Same rules as the ID check of a person. */
  z.object({ kind: z.literal('contact_person'), selfieFileId: idSchema, idFileId: idSchema }),
  z.object({ kind: z.literal('licence'), licenceNo: licenceNoSchema }),
]);
export type SubmitCompanyCheckBody = z.infer<typeof submitCompanyCheckBodySchema>;

export const changeCompanyKindBodySchema = z.object({ kind: companyKindSchema });

/** What a worker sees on a company page: what was checked and when, and for an agency the promise and the counts. */
export const companyTrustSchema = z.object({
  /** The name and the city are already public on every job of the company. */
  name: z.string(),
  city: z.string(),
  kind: companyKindSchema,
  verified: z.boolean(),
  suspended: z.boolean(),
  checks: z.array(z.object({ kind: companyCheckKindSchema, at: isoDateSchema })),
  /** An agency only. */
  agency: z
    .object({
      licenceNo: z.string().nullable(),
      /** Always 0: workers pay nothing. This is a rule of the app, not a number the agency can type. */
      workersPay: z.literal(0),
      /** Counted by the app. The agency cannot type these. */
      placed: z.number().int(),
      openComplaints: z.number().int(),
    })
    .nullable(),
});
export type CompanyTrust = z.infer<typeof companyTrustSchema>;

/* ---------- the papers a job needs ---------- */

export const jobRequirementsSchema = z.object({
  docs: z.array(documentKindSchema).max(5),
  portuguese: z.enum(portugueseNeeds).nullable(),
});
export type JobRequirements = z.infer<typeof jobRequirementsSchema>;

export const jobRequirementsViewSchema = z.object({
  requirements: jobRequirementsSchema,
  /** "You have 3 of 4". null for the employer, or when the private box is off. */
  mine: z
    .object({
      met: z.number().int(),
      total: z.number().int(),
      items: z.array(z.object({ key: z.string(), met: z.boolean() })),
    })
    .nullable(),
});

/** The worker agrees to share the papers a job needs, in the same step as the application. */
export const shareOnApplyBodySchema = z.object({
  jobId: idSchema,
  kinds: z.array(documentKindSchema).min(1).max(6),
  days: shareDaysSchema,
});

/* ---------- references (level 4) ---------- */

export const referenceStatusSchema = z.enum(referenceStatuses);
export const referenceRelationSchema = z.enum(referenceRelations);

export const createReferenceBodySchema = z.object({
  /** The job of the profile that the referee is asked about. One reference for each company. */
  workId: idSchema,
  refereeName: z.string().trim().min(2).max(60),
  country: countrySchema,
  number: z.string().trim().min(6).max(20),
});

export const referenceSchema = z.object({
  id: idSchema,
  workId: idSchema,
  employer: z.string(),
  refereeName: z.string(),
  status: referenceStatusSchema,
  relation: referenceRelationSchema.nullable(),
  createdAt: isoDateSchema,
  expiresAt: isoDateSchema,
  confirmedAt: isoDateSchema.nullable(),
});
export type Reference = z.infer<typeof referenceSchema>;
export const myReferencesSchema = z.object({ items: z.array(referenceSchema), confirmed: z.number().int(), needed: z.number().int() });

export const referenceTokenParamsSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{30,64}$/) });

/** What the person who is asked sees (no login). */
export const referenceInviteSchema = z.object({
  personName: z.string(),
  title: z.string(),
  employer: z.string(),
  startMonth: monthSchema,
  endMonth: monthSchema.nullable(),
  expiresAt: isoDateSchema,
});

export const answerReferenceBodySchema = z
  .object({
    answer: z.enum(['confirm', 'decline']),
    relation: referenceRelationSchema.optional(),
    /** The three sentences the referee must agree to. Family is not a reference. */
    knowsPerson: z.boolean().optional(),
    datesOk: z.boolean().optional(),
    notFamily: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.answer !== 'confirm') return;
    if (!v.relation) ctx.addIssue({ code: 'custom', path: ['relation'], message: 'Say how you know this person from work' });
    if (v.knowsPerson !== true || v.datesOk !== true || v.notFamily !== true) ctx.addIssue({ code: 'custom', path: ['knowsPerson'], message: 'Tick all three sentences to confirm' });
  });

/* ---------- types for the apps (the shapes above, named) ---------- */

export type DocumentStatus = z.infer<typeof documentStatusSchema>;
export type IdPaperKind = z.infer<typeof idPaperKindSchema>;
export type ShareDays = z.infer<typeof shareDaysSchema>;
export type SubmitIdBody = z.infer<typeof submitIdBodySchema>;
export type AllowRequestBody = z.input<typeof allowRequestBodySchema>;
export type CreateDocumentRequestBody = z.infer<typeof createDocumentRequestBodySchema>;
export type ShareOnApplyBody = z.infer<typeof shareOnApplyBodySchema>;
export type JobRequirementsView = z.infer<typeof jobRequirementsViewSchema>;
export type SharedDocument = z.infer<typeof sharedDocumentSchema>;
export type SharedBundle = z.infer<typeof sharedBundleSchema>;
export type CompanyRequest = z.infer<typeof companyRequestSchema>;
export type StaffLoginBody = z.infer<typeof staffLoginBodySchema>;
export type StaffSession = z.infer<typeof staffSessionSchema>;
export type StaffQueueItem = z.infer<typeof staffQueueItemSchema>;
export type StaffAudit = z.infer<typeof staffAuditSchema>;
export type StaffTeam = z.infer<typeof staffTeamSchema>;
export type CompanyKind = z.infer<typeof companyKindSchema>;
export type CompanyCheckStatus = z.infer<typeof companyCheckStatusSchema>;
export type ReferenceRelation = z.infer<typeof referenceRelationSchema>;
export type ReferenceStatus = z.infer<typeof referenceStatusSchema>;
export type CreateReferenceBody = z.infer<typeof createReferenceBodySchema>;
export type MyReferences = z.infer<typeof myReferencesSchema>;
export type ReferenceInvite = z.infer<typeof referenceInviteSchema>;
export type AnswerReferenceBody = z.input<typeof answerReferenceBodySchema>;
