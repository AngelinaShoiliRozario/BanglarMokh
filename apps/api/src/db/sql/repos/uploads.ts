import { sql, type Kysely } from 'kysely';
import type { DB } from '../schema.js';

/**
 * EVERY column that holds the address of an uploaded file. The clean-up keeps a file as long as one of these points to it.
 * A new column that can hold a file address MUST be added here (a test reads the real tables and fails if one is missing),
 * or the clean-up would delete a file that is still in use.
 */
export const FILE_REFERENCES: ReadonlyArray<{ table: string; column: string }> = [
  { table: 'users', column: 'avatar_url' },
  { table: 'users', column: 'cover_url' },
  { table: 'post_media', column: 'url' },
  { table: 'stories', column: 'media_url' },
  { table: 'conversations', column: 'photo_url' },
  { table: 'messages', column: 'media_url' },
];

/** Columns named like an address that are NOT uploaded files (the test accepts these). */
export const NOT_FILE_REFERENCES: ReadonlyArray<{ table: string; column: string }> = [
  { table: 'uploads', column: 'url' }, // the record of the file itself
  { table: 'stories', column: 'link_url' }, // a web link on a story, not a file of ours
  { table: 'cv_links', column: 'show_photo' }, // a yes/no switch (the CV shows the profile photo), not a file
  // The locked private store (papers). These point to private_files, never to the public uploads folder, so the upload cleaner must not look at them.
  { table: 'documents', column: 'file_id' },
  { table: 'document_shares', column: 'document_id' },
  { table: 'verifications', column: 'selfie_file_id' },
  { table: 'verifications', column: 'id_file_id' },
  { table: 'company_checks', column: 'file_id' },
  { table: 'company_checks', column: 'selfie_file_id' },
  { table: 'company_checks', column: 'id_file_id' },
];

/** "Nothing points to the file of this upload row." The table and column names come from the fixed list above, never from input. */
const notReferenced = (uploadsAlias: string) =>
  sql<boolean>`${sql.join(
    FILE_REFERENCES.map((r) => sql`NOT EXISTS (SELECT 1 FROM ${sql.table(r.table)} AS r WHERE r.${sql.ref(r.column)} = ${sql.ref(`${uploadsAlias}.url`)})`),
    sql` AND `,
  )}`;

export function createUploadsRepo(db: Kysely<DB>) {
  return {
    insert: async (row: { id: string; ownerId: string; kind: string; url: string; bytes: number; width?: number | null; height?: number | null; durationSec?: number | null; createdAt: string }) => {
      await db.insertInto('uploads').values({ width: null, height: null, durationSec: null, ...row }).execute();
    },
    /** The stored size (and length, for videos) of files this user uploaded. The server measured them, so a phone cannot lie about them. */
    async sizesOf(ownerId: string, urls: string[]): Promise<Map<string, { width: number | null; height: number | null; durationSec: number | null }>> {
      if (urls.length === 0) return new Map();
      const rows = await db.selectFrom('uploads').select(['url', 'width', 'height', 'durationSec']).where('ownerId', '=', ownerId).where('url', 'in', urls).execute();
      return new Map(rows.map((r) => [r.url, { width: r.width, height: r.height, durationSec: r.durationSec }]));
    },
    /** Old videos that the server has not measured yet, a page at a time (used by the one-time script `staff:backfill-videos`). */
    /**
     * A page of videos that have no size yet, oldest id first. Pass the last id of the page before to get the next page;
     * pass null for the first page. (An empty text is NOT a valid id on PostgreSQL, so "no start" is null, not "".)
     */
    async videosWithoutSize(afterId: string | null, limit: number): Promise<Array<{ id: string; url: string }>> {
      let q = db
        .selectFrom('uploads')
        .select(['id', 'url'])
        .where('kind', '=', 'video')
        .where((eb) => eb.or([eb('width', 'is', null), eb('height', 'is', null)]));
      if (afterId) q = q.where('id', '>', afterId);
      return q.orderBy('id').limit(limit).execute();
    },
    async setMeasured(id: string, v: { bytes: number; width: number; height: number; durationSec: number | null }): Promise<void> {
      await db.updateTable('uploads').set(v).where('id', '=', id).execute();
    },
    /** Which of these URLs were uploaded by this user? Used to stop people from using other people's files. */
    async ownedBy(ownerId: string, urls: string[]): Promise<Set<string>> {
      if (urls.length === 0) return new Set();
      const rows = await db.selectFrom('uploads').select('url').where('ownerId', '=', ownerId).where('url', 'in', urls).execute();
      return new Set(rows.map((r) => r.url));
    },
    async urlsOf(ownerId: string): Promise<string[]> {
      const rows = await db.selectFrom('uploads').select('url').where('ownerId', '=', ownerId).execute();
      return rows.map((r) => r.url);
    },
    async removeAllOf(ownerId: string): Promise<void> {
      await db.deleteFrom('uploads').where('ownerId', '=', ownerId).execute();
    },
    /** Files uploaded before `cutoff` that nothing points to, oldest first. `afterId` continues after the last id of the page before. */
    async unusedBefore(cutoff: string, afterId: string | null, limit: number): Promise<Array<{ id: string; url: string }>> {
      let q = db.selectFrom('uploads').select(['uploads.id as id', 'uploads.url as url']).where('uploads.createdAt', '<', cutoff).where(notReferenced('uploads'));
      if (afterId) q = q.where('uploads.id', '>', afterId);
      return q.orderBy('uploads.id').limit(limit).execute();
    },
    /** Delete the record of one file, but only if nothing points to it at this very moment (checked again inside the same statement). */
    async removeIfUnused(id: string): Promise<boolean> {
      const res = await db.deleteFrom('uploads').where('id', '=', id).where(notReferenced('uploads')).executeTakeFirst();
      return Number(res.numDeletedRows) > 0;
    },
    async countSince(ownerId: string, since: string): Promise<number> {
      const row = await db
        .selectFrom('uploads')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('ownerId', '=', ownerId)
        .where('createdAt', '>=', since)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
  };
}
