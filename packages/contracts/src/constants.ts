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
 * A media URL is accepted ONLY if it points to a file we stored ourselves.
 * This blocks tracking pixels, javascript: URLs and hot-linked content.
 */
export const mediaUrlRegex = /^\/uploads\/[a-f0-9]{32}\.(webp|jpg|png|mp4|webm|m4a|ogg)$/;
