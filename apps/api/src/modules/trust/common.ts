import type { DocumentKind, VaultDocument } from '@banglarmokh/contracts';
import type { DocumentRow } from '../../db/index.js';
import { hmacHex } from '../../lib/crypto.js';
import type { Deps } from '../../types.js';

/** Letters and digits only, in capitals: "123 456-789" and "123456789" are the same number. */
export const normalizeNumber = (v: string): string => v.replace(/[\s.\-/]/g, '').toUpperCase();

/**
 * A keyed hash of a paper number. It finds the same number on two accounts without keeping the number.
 * The scope keeps the hash of an ID number apart from the hash of a NIF.
 */
export const numberHashOf = (deps: Deps, scope: string, number: string): string => hmacHex(deps.config.keys.docNumber, `${scope}:${normalizeNumber(number)}`);

export const DAY_SEC = 86_400;
export const dayOf = (iso: string): string => iso.slice(0, 10);
/** The last moment of a day (a paper is good until the end of its last day). */
export const endOfDay = (day: string): string => `${day}T23:59:59.999Z`;

/** A list of texts saved as JSON. Anything else becomes an empty list. */
export function textList(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const privateStoreOn = (deps: Pick<Deps, 'config'>): boolean => {
  const f = deps.config.features;
  return f.privateDocuments || f.verification || f.companyChecks;
};

/** What the owner sees of a paper. The number never leaves the server: only the last 3 characters. */
export const toDocument = (d: DocumentRow): VaultDocument => ({
  id: d.id,
  kind: d.kind as DocumentKind,
  status: d.status as VaultDocument['status'],
  last3: d.last3,
  validUntil: d.validUntil,
  hasFile: d.fileId !== null,
  checkedAt: d.checkedAt,
  createdAt: d.createdAt,
});

/** Text that goes into an SMS or a notice: no links, no digits runs, no markup. */
export const plainWords = (v: string, max: number): string =>
  v
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N} '&.,-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
