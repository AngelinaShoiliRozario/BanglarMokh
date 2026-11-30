import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/mobile';

export interface NormalizedPhone {
  /** +351912345678 */
  e164: string;
  country: 'PT' | 'BD';
}

/**
 * Accepts only real mobile numbers of Portugal (+351) and Bangladesh (+880).
 * (The "mobile" data set is needed to tell mobile from landline. The smaller "min" set cannot.)
 * Limiting countries also blocks most SMS-pumping fraud.
 */
export function normalizePhone(country: 'PT' | 'BD', input: string): NormalizedPhone | null {
  const cleaned = input.replace(/[^\d+]/g, '');
  const parsed = parsePhoneNumberFromString(cleaned, country as CountryCode);
  if (!parsed || !parsed.isValid() || parsed.country !== country) return null;
  const type = parsed.getType();
  if (type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') return null;
  return { e164: parsed.number, country };
}
