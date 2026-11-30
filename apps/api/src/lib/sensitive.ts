/**
 * Public posts must never contain bank, card, passport or residence-card numbers (the app tells people this).
 * We look for:
 *   1. card numbers that pass the Luhn check, and IBANs that pass the mod-97 check
 *   2. a document word (passport, NIF, residence ...) followed by a long number
 *   3. the usual passport shape: 1-2 capital letters + 6-8 digits (for example N1234567, A01234567)
 * Normal numbers (prices, years, phone numbers with no document word) are not blocked.
 */

/** Words that mean "the number after me is an ID or an account". English, Portuguese, Bangla. */
const DOC_WORD =
  /(?:passport|passaporte|পাসপোর্ট|residence|resid[eê]ncia|t[ií]tulo\s+de|cart[aã]o|\bnif\b|\bniss\b|\bnib\b|\biban\b|\bnid\b|national\s+id|account\s+(?:no|number)|\bconta\b|bank\s+account|\bssn\b|এনআইডি|জাতীয়\s+পরিচয়)/giu;
/** A number of 6 or more digits, maybe with a few letters in front and spaces or dashes inside. */
const LONG_NUMBER = /^[^\d\n]{0,25}?(?:[A-Za-z]{1,3}[ -]?)?\d(?:[ -]?\d){5,}/u;

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function ibanOk(iban: string): boolean {
  if (iban.length < 15 || iban.length > 34) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const code = ch.charCodeAt(0);
    const val = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const d of val) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1;
}

export function containsSensitiveNumber(text: string): boolean {
  for (const m of text.matchAll(DOC_WORD)) {
    const after = text.slice((m.index ?? 0) + m[0].length);
    if (LONG_NUMBER.test(after)) return true;
  }
  if (/(?<![A-Za-z0-9])[A-Z]{1,2}\d{6,8}(?![A-Za-z0-9])/.test(text)) return true;
  for (const m of text.matchAll(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return true;
  }
  for (const m of text.matchAll(/\b[A-Za-z]{2}\d{2}(?: ?[A-Za-z0-9]{4}){2,7}(?: ?[A-Za-z0-9]{1,4})?\b/g)) {
    if (ibanOk(m[0].replace(/\s/g, '').toUpperCase())) return true;
  }
  return false;
}
