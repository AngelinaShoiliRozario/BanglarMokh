import {
  bookingSchema,
  conversationSchema,
  createBookingBodySchema,
  createServiceBodySchema,
  idParamsSchema,
  marketplaceLimits,
  okSchema,
  pageOf,
  serviceSchema,
  servicesQuerySchema,
  updateServiceBodySchema,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { ServiceRow } from '../../db/index.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { toPage } from '../../lib/pagination.js';
import { listWords } from '../../lib/text.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { createChatsService } from '../chats/service.js';
import { assertCleanText, assertNotImpersonating, isBookableDay } from '../marketplace/guards.js';
import { toBooking, toService } from '../marketplace/mappers.js';
import { notify } from '../notifications/service.js';

export const serviceRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  const chats = createChatsService(deps);
  app.addHook('onRequest', app.authenticate);

  /** A service this person may see: active, from an active person, and nobody blocked the other. */
  async function visibleService(viewerId: string, id: string): Promise<ServiceRow> {
    const s = await db.services.byId(id);
    if (!s || s.status !== 'active') throw notFound('Service not found');
    if (s.ownerId !== viewerId) {
      const owner = await db.users.byId(s.ownerId);
      if (!owner || owner.status !== 'active' || (await db.blocks.between(viewerId, s.ownerId))) throw notFound('Service not found');
    }
    return s;
  }

  /** My own service. Everybody else gets "not found". A service hidden by moderators cannot be changed. */
  async function ownedService(userId: string, id: string): Promise<ServiceRow> {
    const s = await db.services.byId(id);
    if (!s || s.ownerId !== userId || s.status === 'hidden') throw notFound('Service not found');
    return s;
  }

  app.get('/', { schema: { querystring: servicesQuerySchema, response: { 200: pageOf(serviceSchema) } } }, async (req) => {
    const { cursor, limit: size, category, q, scope } = req.query;
    const words = listWords(q);
    if (words === null) return { items: [], nextCursor: null }; // text with no usable word finds nothing (never everything)
    const rows = await db.services.list(req.userId, { cursor, limit: size, category, words, mine: scope === 'mine' });
    const page = toPage(rows, size);
    return { items: page.items.map((r) => toService(r, req.userId)), nextCursor: page.nextCursor };
  });

  app.post(
    '/',
    { config: limit(deps, 10, '1 hour'), schema: { body: createServiceBodySchema, response: { 201: serviceSchema } } },
    async (req, reply) => {
      const b = req.body;
      assertNotImpersonating(b.title);
      assertCleanText(b.title, b.rate, b.area, b.bio);
      if ((await db.services.countActiveOf(req.userId)) >= marketplaceLimits.activeServicesPerPerson) {
        throw unprocessable('service_limit', 'You have too many services. Remove one first.');
      }
      const id = newId();
      const now = nowIso();
      await db.services.insert({
        id, ownerId: req.userId, title: b.title, category: b.category, rate: b.rate, area: b.area, bio: b.bio,
        status: 'active', createdAt: now, updatedAt: now,
      });
      reply.code(201);
      return toService((await db.services.byId(id))!, req.userId);
    },
  );

  app.patch(
    '/:id',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: updateServiceBodySchema, response: { 200: serviceSchema } } },
    async (req) => {
      const s = await ownedService(req.userId, req.params.id);
      const b = req.body;
      if (b.title !== undefined) assertNotImpersonating(b.title);
      assertCleanText(b.title, b.rate, b.area, b.bio);
      const patch: Parameters<typeof db.services.update>[1] = {};
      if (b.title !== undefined) patch.title = b.title;
      if (b.category !== undefined) patch.category = b.category;
      if (b.rate !== undefined) patch.rate = b.rate;
      if (b.area !== undefined) patch.area = b.area;
      if (b.bio !== undefined) patch.bio = b.bio;
      if (b.status !== undefined) patch.status = b.status;
      await db.services.update(s.id, patch, nowIso());
      return toService((await db.services.byId(s.id))!, req.userId);
    },
  );

  /** Removing a service also removes its past bookings, so it is refused while a customer still waits. (Pause it instead.) */
  app.delete('/:id', { config: limit(deps, 30, '1 hour'), schema: { params: idParamsSchema, response: { 200: okSchema } } }, async (req) => {
    const s = await ownedService(req.userId, req.params.id);
    if ((await db.services.bookings.countOpenForService(s.id)) > 0) {
      throw conflict('has_open_bookings', 'Answer or finish your open bookings first, or pause the service.');
    }
    await db.services.remove(s.id);
    return { ok: true as const };
  });

  /** Ask for a visit: a day, a time of day and an address. The provider accepts or declines. */
  app.post(
    '/:id/book',
    { config: limit(deps, 20, '1 hour'), schema: { params: idParamsSchema, body: createBookingBodySchema, response: { 201: bookingSchema } } },
    async (req, reply) => {
      const s = await visibleService(req.userId, req.params.id);
      if (s.ownerId === req.userId) throw unprocessable('own_service', 'You cannot book your own service');
      const b = req.body;
      if (!isBookableDay(b.day)) throw unprocessable('bad_day', 'Choose a day from today up to 6 months ahead');
      assertCleanText(b.address);
      if (await db.services.bookings.hasOpen(req.userId, s.id)) {
        throw conflict('booking_exists', 'You already have an open booking for this service');
      }
      const id = newId();
      const now = nowIso();
      try {
        await db.transaction(async (tx) => {
          await tx.services.bookings.insert({
            id, serviceId: s.id, customerId: req.userId, providerId: s.ownerId, day: b.day, slot: b.slot,
            address: b.address, status: 'requested', rating: null, createdAt: now, updatedAt: now,
          });
          await notify(tx.notifications, {
            userId: s.ownerId, type: 'service_booking', actorId: req.userId,
            target: { type: 'booking', id }, data: { title: s.title },
          });
        });
      } catch (e) {
        // Two quick taps: the database allows one open booking per person and service.
        if (await db.services.bookings.hasOpen(req.userId, s.id)) throw conflict('booking_exists', 'You already have an open booking for this service');
        throw e;
      }
      reply.code(201);
      return toBooking((await db.services.bookings.byId(id))!, req.userId);
    },
  );

  /** Message the provider about a service. The chat is marked "marketplace". */
  app.post(
    '/:id/contact',
    { config: limit(deps, 30, '1 hour'), schema: { params: idParamsSchema, response: { 200: conversationSchema } } },
    async (req) => {
      const s = await visibleService(req.userId, req.params.id);
      if (s.ownerId === req.userId) throw unprocessable('own_service', 'This is your own service');
      return chats.openMarketplace(req.userId, s.ownerId);
    },
  );
};
