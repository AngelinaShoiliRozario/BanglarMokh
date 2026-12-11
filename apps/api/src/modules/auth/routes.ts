import {
  authResponseSchema,
  okSchema,
  otpRequestBodySchema,
  otpRequestResponseSchema,
  otpVerifyBodySchema,
  refreshResponseSchema,
} from '@banglarmokh/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { forbidden, unauthorized } from '../../lib/errors.js';
import { nowIso, secondsBetween } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { buildMe } from '../users/mappers.js';
import { createAuthService } from './service.js';

const COOKIE = 'bm_rt';
const COOKIE_PATH = '/v1/auth';

/** The "host:port" of an Origin header such as "http://192.168.1.5:5173", or null when it is not an address. */
function hostOfOrigin(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { config, db } = deps;
  const svc = createAuthService(deps, app.log);

  /**
   * The cookie is kept until the login ends (at most 10 days after the code was typed), then the browser forgets it by itself.
   * It is a lasting cookie (Max-Age), so a reload, a closed tab or a restarted browser keeps the person logged in.
   */
  const setCookie = (reply: FastifyReply, token: string, expiresAt: string) =>
    reply.setCookie(COOKIE, token, {
      httpOnly: true, // JavaScript on the page can never read it
      secure: config.cookieSecure,
      sameSite: 'lax',
      path: COOKIE_PATH, // sent only to the auth routes
      maxAge: Math.min(config.refreshTtlSec, Math.max(1, secondsBetween(nowIso(), expiresAt))),
    });

  /** CSRF guard for cookie-based routes: a browser request from another website is refused. */
  const checkOrigin = (req: FastifyRequest) => {
    const origin = req.headers.origin;
    if (!origin || config.corsOrigins.includes(origin)) return;
    // Development mode only: the website that is served from the same address as this server. For example a phone on your
    // Wi-Fi that opens http://192.168.1.5:5173, or 127.0.0.1 instead of localhost. A browser fills in Origin and Host by itself,
    // and a page of another website can never make them match. Production never does this: only CORS_ORIGINS count there.
    if (config.isDev && hostOfOrigin(origin) === req.headers.host?.toLowerCase()) return;
    throw forbidden('This website is not allowed', 'bad_origin');
  };

  app.post(
    '/otp/request',
    { config: limit(deps, 10, '1 hour'), schema: { body: otpRequestBodySchema, response: { 200: otpRequestResponseSchema } } },
    async (req) => svc.requestOtp(req.body),
  );

  app.post(
    '/otp/verify',
    { config: limit(deps, 20, '1 hour'), schema: { body: otpVerifyBodySchema, response: { 200: authResponseSchema } } },
    async (req, reply) => {
      const out = await svc.verifyOtp(req.body, req.headers['user-agent']);
      setCookie(reply, out.refreshToken, out.refreshExpiresAt);
      return {
        accessToken: out.accessToken,
        expiresInSec: config.accessTtlSec,
        isNewUser: out.isNewUser,
        user: await buildMe(db, out.user, config.features),
      };
    },
  );

  app.post('/refresh', { config: limit(deps, 60, '1 hour'), schema: { response: { 200: refreshResponseSchema } } }, async (req, reply) => {
    checkOrigin(req);
    const token = req.cookies[COOKIE];
    if (!token) throw unauthorized();
    try {
      const out = await svc.refresh(token, req.headers['user-agent']);
      setCookie(reply, out.refreshToken, out.refreshExpiresAt);
      return { accessToken: out.accessToken, expiresInSec: config.accessTtlSec };
    } catch (e) {
      reply.clearCookie(COOKIE, { path: COOKIE_PATH });
      throw e;
    }
  });

  app.post('/logout', { schema: { response: { 200: okSchema } } }, async (req, reply) => {
    checkOrigin(req);
    const token = req.cookies[COOKIE];
    if (token) await svc.logout(token);
    reply.clearCookie(COOKIE, { path: COOKIE_PATH });
    return { ok: true as const };
  });
};
