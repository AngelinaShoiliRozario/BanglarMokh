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
import { limit } from '../../plugins/security.js';
import { buildMe } from '../users/mappers.js';
import { createAuthService } from './service.js';

const COOKIE = 'bm_rt';
const COOKIE_PATH = '/v1/auth';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { config, db } = deps;
  const svc = createAuthService(deps, app.log);

  const setCookie = (reply: FastifyReply, token: string) =>
    reply.setCookie(COOKIE, token, {
      httpOnly: true, // JavaScript on the page can never read it
      secure: config.cookieSecure,
      sameSite: 'lax',
      path: COOKIE_PATH, // sent only to the auth routes
      maxAge: config.refreshTtlSec,
    });

  /** CSRF guard for cookie-based routes: a browser request from another website is refused. */
  const checkOrigin = (req: FastifyRequest) => {
    const origin = req.headers.origin;
    if (origin && !config.corsOrigins.includes(origin)) throw forbidden('This website is not allowed', 'bad_origin');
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
      setCookie(reply, out.refreshToken);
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
      setCookie(reply, out.refreshToken);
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
