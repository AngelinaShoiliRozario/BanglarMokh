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
