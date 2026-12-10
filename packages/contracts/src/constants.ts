/**
 * Fixed lists used by the profile, post and report forms.
 * This file has NO imports on purpose, so the web app can use it without loading zod.
 * (Import it as "@banglarmokh/contracts/constants".)
 */
export const langs = ['en', 'bn', 'pt'] as const;
export const cities = ['Lisbon', 'Porto', 'Algarve', 'Alentejo', 'Setúbal', 'Other'] as const;
export const districts = ['Sylhet', 'Dhaka', 'Chattogram', 'Noakhali', 'Cumilla', 'Other'] as const;
export const topics = ['papers', 'housing', 'health', 'work', 'language', 'other'] as const;
export const reportReasons = ['job', 'fee', 'scam', 'hate', 'false', 'other'] as const;
export const storyColors = ['green', 'coral', 'blue'] as const;
/** "Alerts when someone mentions me" (Change 4): from everyone, from friends only, or never. The mention itself still shows in the comment. */
export const mentionAlertChoices = ['everyone', 'friends', 'off'] as const;

/* ---------- Jobs and Services portals ---------- */
/** Stable codes. The words people read ("Agriculture", "Kitchen") come from the translation files. */
export const jobCategories = ['agriculture', 'restaurant', 'construction', 'delivery'] as const;
export const serviceCategories = ['electrician', 'plumber', 'laundry', 'legal', 'shifting'] as const;
export const accommodations = ['provided', 'shared', 'none'] as const;
/** The steps an employer moves an application through. */
export const applicationStatuses = ['new', 'shortlisted', 'interview', 'hired', 'rejected'] as const;
export const bookingStatuses = ['requested', 'accepted', 'declined', 'completed', 'cancelled'] as const;
export const bookingSlots = ['morning', 'afternoon', 'evening'] as const;

/* ---------- Search (Change 5) ---------- */
/** The tabs of the search page, the filters of posts, and the biggest number a count shows ("1000+"). */
export const searchTabs = ['top', 'posts', 'people', 'groups', 'jobs', 'services'] as const;
export const postSearchTypes = ['all', 'photos', 'videos'] as const;
export const postSearchWhens = ['any', 'today', 'week', 'month'] as const;
export const postSearchSorts = ['newest', 'helpful'] as const;
export const searchTotalCap = 1000;

/* ---------- Profile and CV (Change 6) ---------- */
/** How well someone speaks a language: the European scale (A1 = first words, C2 = nearly perfect), plus "native". Best first. */
export const languageLevels = ['native', 'c2', 'c1', 'b2', 'b1', 'a2', 'a1'] as const;
/** The languages a CV can be written in. Portuguese comes first because the employers are in Portugal. */
export const cvLangs = ['pt', 'en', 'bn'] as const;
/** For how many days a private CV link works. The person picks one of these. */
export const cvLinkDays = [1, 7, 30] as const;
/** Who may see "Open to work": everybody, only companies that BanglarMokh has checked, or nobody. */
export const openToWorkAudiences = ['everyone', 'employers', 'nobody'] as const;
/** Who may see the work card (trade, languages, skills, work history, training): friends (the default) or everybody. */
export const workVisibilities = ['friends', 'everyone'] as const;
export const trainingKinds = ['training', 'licence'] as const;
/** The four free levels of trust. Only a check that really happened gives a tick. */
export const trustLevels = ['phone', 'id', 'work_ready', 'trusted'] as const;
/** The most a person can keep (stops long lists and spam). */
export const profileLimits = { skills: 12, languages: 6, workHistory: 20, trainings: 20, activeCvLinks: 10 } as const;

/* ---------- Verification, private papers, company checks and references (Phases 6 and 7) ---------- */
/** The papers a person can keep in their private box. Banking, health and criminal-record papers are NOT collected, on purpose. */
export const documentKinds = ['passport', 'residence_permit', 'nif', 'niss', 'driving_licence', 'training'] as const;
/** added = waiting for a check, checked = a person looked at it on a date, rejected, expired = the paper ran out. */
export const documentStatuses = ['added', 'checked', 'rejected', 'expired'] as const;
/** The paper shown for the ID check (level 2). */
export const idPaperKinds = ['passport', 'residence_permit', 'id_card'] as const;
export const verificationLevels = ['id', 'work_ready'] as const;
export const verificationStatuses = ['pending', 'approved', 'rejected', 'expired', 'revoked'] as const;
/** For how many days a company may look at the papers a worker allowed. 14 is the normal choice. */
export const shareDays = [7, 14, 30] as const;
export const documentRequestStatuses = ['pending', 'allowed', 'declined', 'withdrawn'] as const;
export const companyKinds = ['company', 'agency'] as const;
/** The checks of the company checklist. "contact_person" is the ID check of the owner (level 2), so it has no paper of its own. */
export const companyCheckKinds = ['nipc', 'registry', 'tax', 'social_security', 'contact_person', 'licence'] as const;
export const companyCheckStatuses = ['missing', 'pending', 'ok', 'failed', 'expired', 'revoked'] as const;
/** What each kind of page must show before it can say "Verified". An agency shows everything a company does, plus its licence. */
export const requiredCompanyChecks = {
  company: ['nipc', 'registry', 'tax', 'social_security', 'contact_person'],
  agency: ['nipc', 'registry', 'tax', 'social_security', 'contact_person', 'licence'],
} as const;
/** How long a passed check lasts when the paper itself has no end date. The licence is looked at again every month. */
export const companyCheckDays = { registry: 365, licence: 31 } as const;
export const referenceRelations = ['manager', 'colleague', 'client'] as const;
export const referenceStatuses = ['sent', 'confirmed', 'declined', 'expired'] as const;
/** How much Portuguese a job needs. */
export const portugueseNeeds = ['basic', 'good'] as const;
export const staffRoles = ['checker', 'admin'] as const;
export const trustLimits = {
  documentsPerPerson: 20,
  /** Photos of papers one person may upload in 24 hours. */
  privateUploadsPerDay: 10,
  /** Requests for papers one company may send in 24 hours. */
  requestsPerCompanyPerDay: 30,
  referencesPerPerson: 6,
  /** Days a person who is asked for a reference has to answer. Then the link stops working. */
  referenceDays: 14,
  /** How many reference requests one phone number may get in 7 days (from any people), so nobody can be flooded with SMS. */
  referenceAsksPerPhoneWeek: 3,
  /** Confirmed references (from different companies) that give the "References" tick. */
  referencesNeeded: 2,
  /** Days the selfie and the ID photo of a check are kept after the decision. Then they are deleted. */
  checkFilesKeepDays: 30,
  /** The "Work-ready" tick asks for a new check this many days before the permit ends. */
  permitReminderDays: 90,
  /** Confirmed fee reports (from different, established accounts) that suspend an agency until a person looks. */
  feeReportsToSuspend: 3,
} as const;

/** A post can have up to this many photos (or one video). */
export const maxPostImages = 10;
/**
 * How far comments can branch: 0 = under the post, 1 = reply to a comment, 2 = reply to a reply.
 * Someone who answers a comment that is already at the last level is placed next to it, so threads stay readable on a phone.
 */
export const maxReplyDepth = 2;

/** How many things one person or company may keep open at the same time (stops spam listings). */
export const marketplaceLimits = { activeJobsPerCompany: 25, activeServicesPerPerson: 10, openBookingsPerService: 1, questionsPerPersonPerJob: 5 } as const;

/**
 * Checks a Portuguese tax number (NIF / NIPC): 9 digits and the official check digit.
 * It only catches typing mistakes. It does NOT prove that the number belongs to this person or company.
 */
export function isValidPtTaxId(value: string): boolean {
  const digits = value.replace(/[\s.-]/g, '');
  if (!/^\d{9}$/.test(digits)) return false;
  if (!'12356789'.includes(digits[0]!)) return false;
  let sum = 0;
  for (let i = 0; i < 8; i += 1) sum += Number(digits[i]) * (9 - i);
  const check = 11 - (sum % 11);
  return Number(digits[8]) === (check >= 10 ? 0 : check);
}

/**
 * Checks a Portuguese social security number (NISS): 11 digits that start with 1 or 2, and the check digit.
 * Like the NIF check, it only catches typing mistakes. It does NOT prove that the number belongs to this person.
 */
export function isValidPtNiss(value: string): boolean {
  const digits = value.replace(/[\s.-]/g, '');
  if (!/^[12]\d{10}$/.test(digits)) return false;
  const weights = [29, 23, 19, 17, 13, 11, 7, 5, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(digits[i]) * weights[i]!;
  return Number(digits[10]) === 9 - (sum % 10);
}


/**
 * A media URL is accepted ONLY if it points to a file we stored ourselves.
 * This blocks tracking pixels, javascript: URLs and hot-linked content.
 */
export const mediaUrlRegex = /^\/uploads\/[a-f0-9]{32}\.(webp|jpg|png|mp4|webm|m4a|ogg)$/;
