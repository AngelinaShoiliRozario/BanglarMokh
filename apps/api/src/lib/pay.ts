/**
 * The monthly pay in euros that an employer wrote in the free text of a job ("€1,150 / month", "1.150€ por mês", "€7.50/hour").
 * It lets the Jobs search filter by "pay per month". It returns null when the text does not clearly say a pay per month
 * (a rate per hour, per day or per week is NOT turned into a month by guessing), so such a job is simply not found by that filter.
 * The employer's own text is always what people read; this number is only used for the filter.
 */
export function parseMonthlyPay(text: string): number | null {
  const t = text.toLowerCase();
  // A different period is named: do not guess.
  if (/(\/\s*h\b|\bhour|\bhora|\bper hour|\/\s*day|\bday\b|\bdia\b|\bdaily|\bweek|\bsemana|\/\s*dia)/.test(t)) return null;
  // The first number, with thousands signs ("1,150" or "1.150") and an optional decimal part ("1,150.50").
  const found = /\d[0-9.,\u00a0\u202f ]*\d|\d/.exec(t);
  if (!found) return null;
  const raw = found[0].replace(/[\u00a0\u202f ]/g, '');
  let whole: string;
  if (/^\d+$/.test(raw)) whole = raw; // 1150
  else if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) whole = raw.replace(/[.,]/g, ''); // 1,150 or 1.150: the sign before exactly 3 digits is a thousands sign
  else if (/^\d{1,3}([.,]\d{3})+[.,]\d{1,2}$/.test(raw)) whole = raw.replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, ''); // 1,150.50 or 1.150,50
  else if (/^\d+[.,]\d{1,2}$/.test(raw)) whole = raw.replace(/[.,]\d{1,2}$/, ''); // 1150.50
  else return null;
  const n = Number(whole);
  // A real monthly pay in Portugal is between about 100 and 20000 euros. A smaller number is probably an hour rate without the word.
  return Number.isInteger(n) && n >= 300 && n <= 20000 ? n : null;
}
