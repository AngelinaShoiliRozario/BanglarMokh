import {
  bookingSchema,
  bookingsQuerySchema,
  conversationSchema,
  idParamsSchema,
  pageOf,
  rateBookingBodySchema,
  updateBookingBodySchema,
  type BookingStatus,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { BookingRow } from '../../db/index.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { toPage } from '../../lib/pagination.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { createChatsService } from '../chats/service.js';
import { toBooking } from '../marketplace/mappers.js';
import { notify } from '../notifications/service.js';

/** Who may change a booking, and to what. Anything else is refused. */
const ALLOWED: Record<'customer' | 'provider', Partial<Record<BookingStatus, BookingStatus[]>>> = {
  provider: { requested: ['accepted', 'declined'], accepted: ['completed', 'cancelled'] },
  customer: { requested: ['cancelled'], accepted: ['cancelled'] },
};

export const bookingRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const chats = createChatsService(deps);
  app.addHook('onRequest', app.authenticate);

  /** A booking of mine, as customer or as provider. Everybody else gets "not found". */
  async function myBooking(userId: string, id: string): Promise<{ b: BookingRow; role: 'customer' | 'provider' }> {
    const b = await db.services.bookings.byId(id);
    if (!b || (b.customerId !== userId && b.providerId !== userId)) throw notFound('Booking not found');
    return { b, role: b.providerId === userId ? 'provider' : 'customer' };
  }

  app.get('/', { schema: { querystring: bookingsQuerySchema, response: { 200: pageOf(bookingSchema) } } }, async (req) => {
    const rows = await db.services.bookings.listFor(req.userId, req.query.role, { cursor: req.query.cursor, limit: req.query.limit });
    const page = toPage(rows, req.query.limit);
    return { items: page.items.map((b) => toBooking(b, req.userId)), nextCursor: page.nextCursor };
  });

  app.patch(
    '/:id',
    { config: limit(deps, 120, '1 hour'), schema: { params: idParamsSchema, body: updateBookingBodySchema, response: { 200: bookingSchema } } },
    async (req) => {
      const { b, role } = await myBooking(req.userId, req.params.id);
      const next = req.body.status;
      if (!ALLOWED[role][b.status as BookingStatus]?.includes(next)) {
        throw conflict('bad_transition', 'This change is not possible now');
      }
      await db.transaction(async (tx) => {
        // Compare-and-set: if the other person changed it a moment ago, this fails instead of overwriting.
        if (!(await tx.services.bookings.setStatus(b.id, b.status, next, nowIso()))) {
          throw conflict('bad_transition', 'This booking was just changed. Please refresh.');
        }
        await notify(tx.notifications, {
          userId: role === 'provider' ? b.customerId : b.providerId, type: 'booking_update', actorId: req.userId,
          target: { type: 'booking', id: b.id }, data: { title: b.serviceTitle, status: next },
        });
      });
      return toBooking((await db.services.bookings.byId(b.id))!, req.userId);
    },
  );

  /** The customer gives 1 to 5 stars after the work is done. One rating per booking, and it cannot be changed. */
  app.post(
    '/:id/rate',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: rateBookingBodySchema, response: { 200: bookingSchema } } },
    async (req) => {
      const { b, role } = await myBooking(req.userId, req.params.id);
      if (role !== 'customer') throw notFound('Booking not found');
      if (b.status !== 'completed') throw conflict('not_completed', 'You can rate after the work is done');
      if (!(await db.services.bookings.setRating(b.id, req.body.rating, nowIso()))) {
        throw conflict('already_rated', 'You already rated this booking');
      }
      await notify(db.notifications, {
        userId: b.providerId, type: 'booking_update', actorId: req.userId,
        target: { type: 'booking', id: b.id }, data: { title: b.serviceTitle, status: 'rated' },
      });
      return toBooking((await db.services.bookings.byId(b.id))!, req.userId);
    },
  );

  /** Either side can message the other about a booking that is still alive. */
  app.post(
    '/:id/contact',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, response: { 200: conversationSchema } } },
    async (req) => {
      const { b, role } = await myBooking(req.userId, req.params.id);
      if (b.status === 'declined' || b.status === 'cancelled') throw unprocessable('booking_closed', 'This booking is closed');
      return chats.openMarketplace(req.userId, role === 'provider' ? b.customerId : b.providerId);
    },
  );
};
