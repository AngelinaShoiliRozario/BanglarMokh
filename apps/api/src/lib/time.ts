/** Timestamps are always UTC ISO-8601 strings, like 2026-11-30T10:16:16.000Z. */
export const nowIso = (): string => new Date().toISOString();
export const addSeconds = (iso: string, sec: number): string => new Date(Date.parse(iso) + sec * 1000).toISOString();
export const secondsBetween = (fromIso: string, toIso: string): number => Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 1000);
