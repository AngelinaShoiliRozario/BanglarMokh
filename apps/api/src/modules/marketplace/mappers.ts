import {
  cvSnapshotSchema,
  type Accommodation,
  type Applicant,
  type ApplicationStatus,
  type Booking,
  type BookingSlot,
  type BookingStatus,
  type Cv,
  type CvSnapshot,
  type Job,
  type JobCategory,
  type JobQuestion,
  type MyCompany,
  type Service,
  type ServiceCategory,
} from '@banglarmokh/contracts';
import type { ApplicantRow, BookingRow, CompanyRow, CvRow, JobRow, QuestionRow, ServiceRow } from '../../db/index.js';
import { brief } from '../shared.js';

/* Database rows -> the shapes the app receives. Nothing private leaves here:
 * no tax number (only the owner's own view), no owner id of a company, no hidden state. */

const EMPTY_CV: CvSnapshot = { fullName: '', phone: '', legalStatus: '', city: '', skills: '' };

/** The CV copy saved with an application. Bad or old data becomes an empty CV instead of a crash. */
export function parseCv(json: string): CvSnapshot {
  try {
    const r = cvSnapshotSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : EMPTY_CV;
  } catch {
    return EMPTY_CV;
  }
}

function parsePerks(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

export const toCv = (r: CvRow): Cv => ({
  fullName: r.fullName,
  phone: r.phone,
  legalStatus: r.legalStatus,
  city: r.city,
  skills: r.skills,
  updatedAt: r.updatedAt,
});

export const toMyCompany = (c: CompanyRow): MyCompany => ({
  id: c.id,
  name: c.name,
  verified: c.verifiedAt !== null,
  city: c.city,
  about: c.about,
  nipc: c.nipc,
  createdAt: c.createdAt,
});

export function toJob(r: JobRow, viewerId: string): Job {
  const isOwner = r.ownerId === viewerId;
  return {
    id: r.id,
    company: { id: r.companyId, name: r.companyName, verified: r.companyVerifiedAt !== null },
    title: r.title,
    city: r.city,
    location: r.location,
    category: r.category as JobCategory,
    salary: r.salary,
    accommodation: r.accommodation as Accommodation,
    perks: parsePerks(r.perks),
    language: r.language,
    status: r.status === 'active' ? 'active' : 'closed', // a job hidden by moderators never reaches this point
    questionCount: Number(r.questionCount),
    applicantCount: isOwner ? Number(r.applicantCount) : null, // only the employer sees how many applied
    viewer: {
      isOwner,
      applied: r.applicationStatus !== null,
      applicationStatus: (r.applicationStatus as ApplicationStatus | null) ?? null,
    },
    createdAt: r.createdAt,
  };
}

export const toApplicant = (r: ApplicantRow): Applicant => ({
  id: r.id,
  job: { id: r.jobId, title: r.jobTitle },
  applicant: brief({ id: r.applicantId, name: r.applicantName, avatarUrl: r.applicantAvatarUrl, city: r.applicantCity }),
  cv: parseCv(r.cv),
  note: r.note,
  status: r.status as ApplicationStatus,
  createdAt: r.createdAt,
});

export const toQuestion = (r: QuestionRow): JobQuestion => ({
  id: r.id,
  jobId: r.jobId,
  author: brief({ id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatarUrl, city: r.authorCity }),
  text: r.text,
  answer: r.answer,
  answeredAt: r.answeredAt,
  createdAt: r.createdAt,
});

/** One decimal, for example 4.8. Worked out here (not in SQL) so SQLite and PostgreSQL always agree. */
export const averageRating = (sum: number, count: number): number | null =>
  Number(count) > 0 ? Math.round((Number(sum) / Number(count)) * 10) / 10 : null;

export const toService = (r: ServiceRow, viewerId: string): Service => ({
  id: r.id,
  owner: brief({ id: r.ownerId, name: r.ownerName, avatarUrl: r.ownerAvatarUrl, city: r.ownerCity }),
  title: r.title,
  category: r.category as ServiceCategory,
  rate: r.rate,
  area: r.area,
  bio: r.bio,
  status: r.status === 'active' ? 'active' : 'paused',
  rating: averageRating(r.ratingSum, r.ratingCount),
  ratingCount: Number(r.ratingCount),
  completedCount: Number(r.completedCount),
  viewer: { isOwner: r.ownerId === viewerId },
  createdAt: r.createdAt,
});

/**
 * The customer's address reaches the provider only after the provider accepted the booking.
 * Until then (and after a "declined" or "cancelled") the provider gets an empty address, so a fake provider
 * who never answers cannot collect home addresses. The customer always sees their own address.
 */
export const toBooking = (r: BookingRow, viewerId: string): Booking => ({
  id: r.id,
  service: { id: r.serviceId, title: r.serviceTitle, category: r.serviceCategory as ServiceCategory, rate: r.serviceRate },
  customer: brief({ id: r.customerId, name: r.customerName, avatarUrl: r.customerAvatarUrl, city: r.customerCity }),
  provider: brief({ id: r.providerId, name: r.providerName, avatarUrl: r.providerAvatarUrl, city: r.providerCity }),
  day: r.day,
  slot: r.slot as BookingSlot,
  address: r.providerId === viewerId && r.status !== 'accepted' && r.status !== 'completed' ? '' : r.address,
  status: r.status as BookingStatus,
  rating: r.rating,
  createdAt: r.createdAt,
});
