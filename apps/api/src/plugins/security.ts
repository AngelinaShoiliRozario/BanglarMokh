import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../lib/errors.js';
import type { Deps } from '../types.js';

/** Security headers, CORS allow-list, cookies and rate limits. */
export async function setupSecurity(app: FastifyInstance, deps: Deps): Promise<void> {
  const { config } = deps;

  // Strict headers. This is a JSON API, so nothing may be framed, scripted or sniffed.
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  // Only our own web app may call the API from a browser.
  await app.register(cors, {
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });

  await app.register(cookie);

  // The limiter follows the MODE (see config.ts): OFF in development mode, always ON in production.
  if (config.rateLimit) {
    await app.register(rateLimit, {
      global: true,
      max: 240,
      timeWindow: '1 minute',
      hook: 'preHandler', // runs after login check, so we can count per person instead of per IP
      // Health checks and (already unguessable) media files are not limited, or a busy feed would block itself.
      allowList: (req) => req.url === '/healthz' || req.url === '/readyz' || req.url.startsWith('/uploads/'),
      keyGenerator: (req) => (req as { userId?: string }).userId || req.ip,
      errorResponseBuilder: (_req, ctx) =>
        new AppError(429, 'rate_limited', 'Too many requests. Please slow down.', { retryAfterSec: Math.ceil(ctx.ttl / 1000) }),
    });
  }
}

/** Per-route limit. When rate limiting is OFF (development mode, or some tests) the plugin is not loaded and this is ignored. */
export function limit(deps: Deps, max: number, timeWindow: string): { rateLimit: { max: number; timeWindow: string } | false } {
  return { rateLimit: deps.config.rateLimit ? { max, timeWindow } : false };
}
