import type { Country } from './api/endpoints';

export const DIAL: Record<Country, string> = { PT: '+351', BD: '+880' };
export const PLACEHOLDER: Record<Country, string> = { PT: '912 345 678', BD: '1712 345 678' };

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** Shows what the person typed in tidy groups: 912345678 -> "912 345 678". The server still checks the real number. */
export function groupNumber(country: Country, raw: string): string {
  let d = digitsOnly(raw);
  if (country === 'BD') d = d.replace(/^0+/, ''); // a leading 0 is not part of the +880 number
  const first = country === 'BD' ? 4 : 3;
  const parts = [d.slice(0, first), d.slice(first, first + 3), d.slice(first + 3, first + 6), d.slice(first + 6)];
  return parts.filter(Boolean).join(' ');
}

export function displayNumber(country: Country, raw: string): string {
  return `${DIAL[country]} ${groupNumber(country, raw)}`.trim();
}

/** A cheap check before we bother the server: too short numbers are never valid. */
export function looksLikeNumber(raw: string): boolean {
  const n = digitsOnly(raw).length;
  return n >= 7 && n <= 15;
}
