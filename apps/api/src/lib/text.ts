/** Lower-case, accent-free text used for searching names. */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Remove characters that have a special meaning inside SQL LIKE. */
export function likeSafe(s: string): string {
  return s.replace(/[%_\\]/g, '');
}

export function snippet(s: string, max = 80): string {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > max ? one.slice(0, max - 1) + '…' : one;
}

/**
 * The form of a text that search compares (Change 5): NFC, lower case, no accents on LATIN letters, one space between words.
 * "Ação  de Graças" and "acao de gracas" become the same text, so a phone without accents still finds Portuguese words.
 * Bangla vowel signs are marks too, so only a mark that comes right after a Latin letter is removed: Bangla words stay whole.
 */
export function foldForSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/(?<=\p{Script=Latin})\p{M}+/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The words of a search text, for the search page. At most `max` words, each at most 30 characters and none twice.
 * A leading "#" is dropped. A word with fewer than 2 characters is dropped too (it would match almost everything).
 * No word left means "nothing can match": callers must then return NO results, never everything.
 */
export function searchWords(q: string, max = 5): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of q.normalize('NFC').split(/\s+/)) {
    const word = [...part.replace(/^#+/, '')].slice(0, 30).join('');
    if ([...word].length < 2) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * For the list screens (Jobs, Services, Groups) that have a small search box.
 * No text = no filter (an empty list of words). Text without any usable word ("%", "a") = null, which means "nothing can match":
 * the caller must then return an empty list, never everything.
 */
export function listWords(q: string | undefined): string[] | null {
  if (!q || q.trim() === '') return [];
  const words = searchWords(q).map((w) => w.toLowerCase());
  return words.length > 0 ? words : null;
}
