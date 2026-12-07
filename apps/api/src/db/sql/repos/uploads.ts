import type { Kysely } from 'kysely';
import type { DB } from '../schema.js';

export function createUploadsRepo(db: Kysely<DB>) {
  return {
    insert: async (row: { id: string; ownerId: string; kind: string; url: string; bytes: number; width?: number | null; height?: number | null; createdAt: string }) => {
      await db.insertInto('uploads').values({ width: null, height: null, ...row }).execute();
    },
    /** The stored size of pictures this user uploaded (for the photo grid of a new post). */
    async sizesOf(ownerId: string, urls: string[]): Promise<Map<string, { width: number | null; height: number | null }>> {
      if (urls.length === 0) return new Map();
      const rows = await db.selectFrom('uploads').select(['url', 'width', 'height']).where('ownerId', '=', ownerId).where('url', 'in', urls).execute();
      return new Map(rows.map((r) => [r.url, { width: r.width, height: r.height }]));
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
