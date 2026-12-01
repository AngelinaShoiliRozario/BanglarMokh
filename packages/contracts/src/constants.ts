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


/**
 * A media URL is accepted ONLY if it points to a file we stored ourselves.
 * This blocks tracking pixels, javascript: URLs and hot-linked content.
 */
export const mediaUrlRegex = /^\/uploads\/[a-f0-9]{32}\.(webp|jpg|png|mp4|webm|m4a|ogg)$/;
