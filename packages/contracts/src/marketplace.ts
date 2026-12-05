import { z } from 'zod';
import {
  accommodations,
  applicationStatuses,
  bookingSlots,
  bookingStatuses,
  isValidPtTaxId,
  jobCategories,
  serviceCategories,
} from './constants.js';
import { citySchema, idSchema, isoDateSchema, pageQuerySchema } from './common.js';
import { userBriefSchema } from './users.js';

/* ============================================================================================
 * Jobs, company portal, services, bookings and the CV.
 * Every text is trimmed and length-limited here, once, for the web app and the API.
 * (The API also refuses bank, card and passport numbers in these texts. See lib/sensitive.ts.)
 * ========================================================================================== */

export const jobCategorySchema = z.enum(jobCategories);
export const serviceCategorySchema = z.enum(serviceCategories);
export const accommodationSchema = z.enum(accommodations);
export const applicationStatusSchema = z.enum(applicationStatuses);
export const bookingStatusSchema = z.enum(bookingStatuses);
export const bookingSlotSchema = z.enum(bookingSlots);
export type JobCategory = z.infer<typeof jobCategorySchema>;
export type ServiceCategory = z.infer<typeof serviceCategorySchema>;
export type Accommodation = z.infer<typeof accommodationSchema>;
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;
export type BookingStatus = z.infer<typeof bookingStatusSchema>;
export type BookingSlot = z.infer<typeof bookingSlotSchema>;

const shortText = (min: number, max: number) => z.string().trim().min(min).max(max);

/** /jobs/:id/questions/:questionId */
export const questionParamsSchema = z.object({ id: idSchema, questionId: idSchema });

/* ---------- the CV (one per person, private) ---------- */

export const cvSchema = z.object({
  fullName: z.string(),
  phone: z.string(),
  legalStatus: z.string(),
  city: z.string(),
  skills: z.string(),
  updatedAt: isoDateSchema,
});
export type Cv = z.infer<typeof cvSchema>;

/** What an employer sees: a copy of the CV taken at the moment of applying. */
export const cvSnapshotSchema = cvSchema.omit({ updatedAt: true });
export type CvSnapshot = z.infer<typeof cvSnapshotSchema>;

export const putCvBodySchema = z.object({
  fullName: shortText(2, 60),
  phone: z
    .string()
    .trim()
    .min(6)
    .max(20)
    .regex(/^\+?[0-9 ()-]{6,20}$/, 'Use only numbers, spaces and +'),
  legalStatus: shortText(0, 60),
  city: shortText(2, 60),
  skills: shortText(2, 200),
});
export type PutCvBody = z.infer<typeof putCvBodySchema>;
/** A person with no CV yet gets { cv: null } instead of an error. */
export const cvResultSchema = z.object({ cv: cvSchema.nullable() });

/* ---------- companies (the employer side) ---------- */

/** What every worker sees next to a job. The tax number is never part of it. */
export const companyBriefSchema = z.object({ id: idSchema, name: z.string(), verified: z.boolean() });
export type CompanyBrief = z.infer<typeof companyBriefSchema>;

/** The company as its own owner sees it. */
export const myCompanySchema = companyBriefSchema.extend({
  city: z.string(),
  about: z.string(),
  nipc: z.string().nullable(),
  createdAt: isoDateSchema,
});
export type MyCompany = z.infer<typeof myCompanySchema>;
/** A person with no company yet gets { company: null } instead of an error. */
export const myCompanyResultSchema = z.object({ company: myCompanySchema.nullable() });

const nipcSchema = z
  .string()
  .trim()
  .refine((v) => isValidPtTaxId(v), 'This tax number is not valid');

export const createCompanyBodySchema = z.object({
  name: shortText(2, 80),
  city: citySchema,
  about: shortText(0, 300).default(''),
  nipc: nipcSchema.optional(),
});
export type CreateCompanyBody = z.infer<typeof createCompanyBodySchema>;

export const updateCompanyBodySchema = z.object({
  name: shortText(2, 80).optional(),
  city: citySchema.optional(),
  about: shortText(0, 300).optional(),
  nipc: nipcSchema.nullable().optional(),
});
export type UpdateCompanyBody = z.infer<typeof updateCompanyBodySchema>;

/* ---------- jobs ---------- */

export const jobSchema = z.object({
  id: idSchema,
  company: companyBriefSchema,
  title: z.string(),
  city: z.string(),
  /** Where exactly, for example "Marvila, Lisbon". */
  location: z.string(),
  category: jobCategorySchema,
  /** Free text written by the employer, for example "€1,150 / month". */
  salary: z.string(),
  accommodation: accommodationSchema,
  perks: z.array(z.string()),
  language: z.string(),
  status: z.enum(['active', 'closed']),
  questionCount: z.number().int(),
  /** Only the company owner sees how many people applied. */
  applicantCount: z.number().int().nullable(),
  viewer: z.object({
    isOwner: z.boolean(),
    applied: z.boolean(),
    applicationStatus: applicationStatusSchema.nullable(),
  }),
  createdAt: isoDateSchema,
});
export type Job = z.infer<typeof jobSchema>;

export const jobsQuerySchema = pageQuerySchema.extend({
  city: citySchema.optional(),
  category: jobCategorySchema.optional(),
  q: z.string().trim().max(40).optional(),
});

export const createJobBodySchema = z.object({
  title: shortText(3, 80),
  city: citySchema,
  location: shortText(0, 80).default(''),
  category: jobCategorySchema,
  salary: shortText(1, 40),
  accommodation: accommodationSchema,
  perks: z.array(shortText(1, 30)).max(5).default([]),
  language: shortText(0, 40).default(''),
});
export type CreateJobBody = z.infer<typeof createJobBodySchema>;

export const updateJobBodySchema = z.object({ status: z.enum(['active', 'closed']) });

/* ---------- applying and the company's applicant list ---------- */

export const applyBodySchema = z.object({ note: shortText(0, 300).default('') });
export const applyResultSchema = z.object({ status: applicationStatusSchema });

export const applicantSchema = z.object({
  id: idSchema,
  job: z.object({ id: idSchema, title: z.string() }),
  applicant: userBriefSchema,
  cv: cvSnapshotSchema,
  note: z.string(),
  status: applicationStatusSchema,
  createdAt: isoDateSchema,
});
export type Applicant = z.infer<typeof applicantSchema>;

export const updateApplicantBodySchema = z.object({ status: applicationStatusSchema });

export const companyOverviewSchema = z.object({
  company: myCompanySchema,
  activeJobs: z.number().int(),
  applicants: z.number().int(),
  /** How many different people have seen one of your jobs. */
  views: z.number().int(),
  jobs: z.array(jobSchema),
});
export type CompanyOverview = z.infer<typeof companyOverviewSchema>;

/* ---------- public questions on a job ---------- */

export const jobQuestionSchema = z.object({
  id: idSchema,
  jobId: idSchema,
  author: userBriefSchema,
  text: z.string(),
  answer: z.string().nullable(),
  answeredAt: isoDateSchema.nullable(),
  createdAt: isoDateSchema,
});
export type JobQuestion = z.infer<typeof jobQuestionSchema>;

export const askQuestionBodySchema = z.object({ text: shortText(3, 300) });
export const answerQuestionBodySchema = z.object({ text: shortText(1, 300) });

/* ---------- services ---------- */

export const serviceSchema = z.object({
  id: idSchema,
  owner: userBriefSchema,
  title: z.string(),
  category: serviceCategorySchema,
  rate: z.string(),
  area: z.string(),
  bio: z.string(),
  status: z.enum(['active', 'paused']),
  /** Average of the ratings customers gave after a finished job. null while nobody rated yet. */
  rating: z.number().nullable(),
  ratingCount: z.number().int(),
  completedCount: z.number().int(),
  viewer: z.object({ isOwner: z.boolean() }),
  createdAt: isoDateSchema,
});
export type Service = z.infer<typeof serviceSchema>;

export const servicesQuerySchema = pageQuerySchema.extend({
  category: serviceCategorySchema.optional(),
  q: z.string().trim().max(40).optional(),
  /** "mine" lists only the services I offer (also the paused ones). */
  scope: z.enum(['all', 'mine']).default('all'),
});

export const createServiceBodySchema = z.object({
  title: shortText(3, 80),
  category: serviceCategorySchema,
  rate: shortText(1, 30),
  area: shortText(2, 80),
  bio: shortText(0, 400).default(''),
});
export type CreateServiceBody = z.infer<typeof createServiceBodySchema>;

export const updateServiceBodySchema = z.object({
  title: shortText(3, 80).optional(),
  category: serviceCategorySchema.optional(),
  rate: shortText(1, 30).optional(),
  area: shortText(2, 80).optional(),
  bio: shortText(0, 400).optional(),
  status: z.enum(['active', 'paused']).optional(),
});
export type UpdateServiceBody = z.infer<typeof updateServiceBodySchema>;

/* ---------- bookings ---------- */

export const bookingSchema = z.object({
  id: idSchema,
  service: z.object({ id: idSchema, title: z.string(), category: serviceCategorySchema, rate: z.string() }),
  customer: userBriefSchema,
  provider: userBriefSchema,
  /** YYYY-MM-DD */
  day: z.string(),
  slot: bookingSlotSchema,
  address: z.string(),
  status: bookingStatusSchema,
  rating: z.number().int().nullable(),
  createdAt: isoDateSchema,
});
export type Booking = z.infer<typeof bookingSchema>;

export const createBookingBodySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD'),
  slot: bookingSlotSchema,
  address: shortText(2, 120),
});
export type CreateBookingBody = z.infer<typeof createBookingBodySchema>;

export const bookingsQuerySchema = pageQuerySchema.extend({
  /** "customer" = what I booked. "provider" = requests for my services. */
  role: z.enum(['customer', 'provider']).default('customer'),
});

export const updateBookingBodySchema = z.object({ status: z.enum(['accepted', 'declined', 'completed', 'cancelled']) });
export const rateBookingBodySchema = z.object({ rating: z.number().int().min(1).max(5) });
