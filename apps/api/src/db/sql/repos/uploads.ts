import type { Kysely } from 'kysely';
import type { DB } from '../schema.js';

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
