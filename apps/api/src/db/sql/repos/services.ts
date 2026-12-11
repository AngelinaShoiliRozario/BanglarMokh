import { sql, type Insertable, type Kysely, type RawBuilder, type Selectable } from 'kysely';
import { lowerContains } from '../like.js';
import type { BookingsTable, DB, ServicesTable } from '../schema.js';

/** A service with its owner and the numbers that come from finished bookings. */
export type ServiceRow = Selectable<ServicesTable> & {
  ownerName: string;
  ownerAvatarUrl: string | null;
  ownerCity: string | null;
  /** Sum of all ratings. The average is worked out in JavaScript, so both databases give the same answer. */
  ratingSum: number;
  ratingCount: number;
  completedCount: number;
};

export type BookingRow = Selectable<BookingsTable> & {
  serviceTitle: string;
  serviceCategory: string;
  serviceRate: string;
  customerName: string;
  customerAvatarUrl: string | null;
  customerCity: string | null;
  providerName: string;
  providerAvatarUrl: string | null;
  providerCity: string | null;
};

const notBlocked = (viewerId: string) =>
  sql<boolean>`NOT EXISTS (
    SELECT 1 FROM blocks b
    WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = s.owner_id)
       OR (b.blocker_id = s.owner_id AND b.blocked_id = ${viewerId})
  )`;

/** The filters of the Services list and of the Services search. */
export interface ServiceFilter {
  category?: string;
  /** The city of the person who offers the service. */
  city?: string;
  /** Lower-case words. Each word must be found in the title, the name of the provider or the area. */
  words?: string[];
}

/**
 * The ONE rule of "which services may this person see in a list", plus the filters. The list and the count both use it.
 * `mine` = everything I offer (also the paused ones). Otherwise: active services of active people, and nobody blocked the other.
 */
function serviceConditions(viewerId: string, f: ServiceFilter & { mine?: boolean }): Array<RawBuilder<boolean>> {
  const parts: Array<RawBuilder<boolean>> = f.mine
    ? [sql<boolean>`s.owner_id = ${viewerId}`, sql<boolean>`s.status IN ('active', 'paused')`]
    : [sql<boolean>`s.status = 'active'`, sql<boolean>`u.status = 'active'`, notBlocked(viewerId)];
  if (f.category) parts.push(sql<boolean>`s.category = ${f.category}`);
  if (f.city) parts.push(sql<boolean>`u.city = ${f.city}`);
  for (const w of f.words ?? []) {
    parts.push(sql<boolean>`(${lowerContains('s.title', w)} OR ${lowerContains('u.name', w)} OR ${lowerContains('s.area', w)})`);
  }
  return parts;
}

export function createServicesRepo(db: Kysely<DB>) {
  const base = () =>
    db
      .selectFrom('services as s')
      .innerJoin('users as u', 'u.id', 's.ownerId')
      .selectAll('s')
      .select([
        'u.name as ownerName',
        'u.avatarUrl as ownerAvatarUrl',
        'u.city as ownerCity',
        sql<number>`(SELECT CAST(COALESCE(SUM(b.rating), 0) AS INTEGER) FROM bookings b WHERE b.service_id = s.id)`.as('ratingSum'),
        sql<number>`(SELECT CAST(COUNT(b.rating) AS INTEGER) FROM bookings b WHERE b.service_id = s.id)`.as('ratingCount'),
        sql<number>`(SELECT CAST(COUNT(*) AS INTEGER) FROM bookings b WHERE b.service_id = s.id AND b.status = 'completed')`.as('completedCount'),
      ]);

  const bookingBase = () =>
    db
      .selectFrom('bookings as b')
      .innerJoin('services as s', 's.id', 'b.serviceId')
      .innerJoin('users as cu', 'cu.id', 'b.customerId')
      .innerJoin('users as pr', 'pr.id', 'b.providerId')
      .selectAll('b')
      .select([
        's.title as serviceTitle',
        's.category as serviceCategory',
        's.rate as serviceRate',
        'cu.name as customerName',
        'cu.avatarUrl as customerAvatarUrl',
        'cu.city as customerCity',
        'pr.name as providerName',
        'pr.avatarUrl as providerAvatarUrl',
        'pr.city as providerCity',
      ]);

  return {
    insert: async (row: Insertable<ServicesTable>) => {
      await db.insertInto('services').values(row).execute();
    },

    byId: (id: string): Promise<ServiceRow | undefined> => base().where('s.id', '=', id).executeTakeFirst(),

    /** The public list, or `mine` = everything I offer (also paused). One more than `limit` comes back. */
    async list(viewerId: string, o: ServiceFilter & { cursor?: string; limit: number; mine?: boolean }): Promise<ServiceRow[]> {
      let q = base();
      for (const part of serviceConditions(viewerId, o)) q = q.where(part);
      if (o.cursor) q = q.where('s.id', '<', o.cursor);
      return q.orderBy('s.id', 'desc').limit(o.limit + 1).execute();
    },

    /** How many services match, counted up to `cap`. */
    async count(viewerId: string, f: ServiceFilter, cap: number): Promise<number> {
      let inner = db.selectFrom('services as s').innerJoin('users as u', 'u.id', 's.ownerId').select(sql<number>`1`.as('one'));
      for (const part of serviceConditions(viewerId, f)) inner = inner.where(part);
      const row = await db
        .selectFrom(inner.limit(cap).as('matches'))
        .select((eb) => eb.fn.countAll().as('n'))
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    async update(id: string, patch: Partial<Pick<ServicesTable, 'title' | 'category' | 'rate' | 'area' | 'bio' | 'status'>>, now: string): Promise<void> {
      await db.updateTable('services').set({ ...patch, updatedAt: now }).where('id', '=', id).execute();
    },

    /** Deletes the service and its bookings. */
    async remove(id: string): Promise<void> {
      await db.deleteFrom('services').where('id', '=', id).execute();
    },

    async countActiveOf(ownerId: string): Promise<number> {
      const row = await db
        .selectFrom('services')
        .select((eb) => eb.fn.countAll().as('n'))
        .where('ownerId', '=', ownerId)
        .where('status', 'in', ['active', 'paused'])
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },

    /* ----- bookings ----- */

    bookings: {
      insert: async (row: Insertable<BookingsTable>) => {
        await db.insertInto('bookings').values(row).execute();
      },

      byId: (id: string): Promise<BookingRow | undefined> => bookingBase().where('b.id', '=', id).executeTakeFirst(),

      async listFor(userId: string, role: 'customer' | 'provider', o: { cursor?: string; limit: number }): Promise<BookingRow[]> {
        let q = bookingBase().where(role === 'customer' ? 'b.customerId' : 'b.providerId', '=', userId);
        if (o.cursor) q = q.where('b.id', '<', o.cursor);
        return q.orderBy('b.id', 'desc').limit(o.limit + 1).execute();
      },

      /** Is there still an unanswered or accepted booking from this customer for this service? */
      async hasOpen(customerId: string, serviceId: string): Promise<boolean> {
        const row = await db
          .selectFrom('bookings')
          .select('id')
          .where('customerId', '=', customerId)
          .where('serviceId', '=', serviceId)
          .where('status', 'in', ['requested', 'accepted'])
          .executeTakeFirst();
        return !!row;
      },

      /** Requests that still wait for an answer or a visit. A service with such bookings cannot be deleted. */
      async countOpenForService(serviceId: string): Promise<number> {
        const row = await db
          .selectFrom('bookings')
          .select((eb) => eb.fn.countAll().as('n'))
          .where('serviceId', '=', serviceId)
          .where('status', 'in', ['requested', 'accepted'])
          .executeTakeFirst();
        return Number(row?.n ?? 0);
      },

      /** Changes the status only if the booking still has the status the caller saw (two quick taps cannot clash). */
      async setStatus(id: string, from: string, to: string, now: string): Promise<boolean> {
        const res = await db.updateTable('bookings').set({ status: to, updatedAt: now }).where('id', '=', id).where('status', '=', from).executeTakeFirst();
        return Number(res.numUpdatedRows) > 0;
      },

      /** true only if the booking was finished and not rated yet (one rating per booking). */
      async setRating(id: string, rating: number, now: string): Promise<boolean> {
        const res = await db
          .updateTable('bookings')
          .set({ rating, updatedAt: now })
          .where('id', '=', id)
          .where('status', '=', 'completed')
          .where('rating', 'is', null)
          .executeTakeFirst();
        return Number(res.numUpdatedRows) > 0;
      },
    },
  };
}
