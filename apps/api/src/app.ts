import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type RouteOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { requestForLog } from './lib/log.js';
import { authRoutes } from './modules/auth/routes.js';
import { bookingRoutes } from './modules/bookings/routes.js';
import { chatRoutes } from './modules/chats/routes.js';
import { companyRoutes } from './modules/companies/routes.js';
import { cvRoutes } from './modules/cv/routes.js';
import { friendRoutes } from './modules/friends/routes.js';
import { groupRoutes } from './modules/groups/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { jobRoutes } from './modules/jobs/routes.js';
import { notificationRoutes } from './modules/notifications/routes.js';
import { postRoutes } from './modules/posts/routes.js';
import { profileRoutes } from './modules/profile/routes.js';
import { publicRoutes } from './modules/profile/public.js';
import { reportRoutes } from './modules/reports/routes.js';
import { searchRoutes } from './modules/search/routes.js';
import { serviceRoutes } from './modules/services/routes.js';
import { storyRoutes } from './modules/stories/routes.js';
import { tagRoutes } from './modules/tags/routes.js';
import { trustRoutes } from './modules/trust/index.js';
import { uploadRoutes } from './modules/uploads/routes.js';
import { userRoutes } from './modules/users/routes.js';
import { setupAuth } from './plugins/auth.js';
import { setupErrors } from './plugins/errors.js';
import { setupSecurity } from './plugins/security.js';
import type { Deps } from './types.js';

/** Media files are named with 32 random hex letters. Nothing else in the folder can ever be served. */
const MEDIA_PATH = /^\/[a-f0-9]{32}\.(webp|jpg|png|mp4|webm|m4a|ogg)$/;

/** Builds the whole server. It never starts listening: server.ts does that, and tests call app.inject(). */
export async function buildApp(deps: Deps, opts: { onRoute?: (route: RouteOptions) => void } = {}): Promise<FastifyInstance> {
  const { config } = deps;

  const app = Fastify({
    logger:
      config.env === 'test'
        ? false
        : {
            level: config.logLevel,
            // Secrets must never reach the logs, even by mistake.
            redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'], remove: true },
            serializers: {
              // Log the path only. Query strings can hold what people searched for.
              req: requestForLog,
            },
            ...(config.env === 'development' ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } } : {}),
          },
    trustProxy: config.trustProxy, // only true when we really sit behind our own proxy, or IPs can be faked
    bodyLimit: 128 * 1024, // JSON requests are small. Files go through /v1/uploads.
    genReqId: () => randomUUID(),
    requestIdHeader: false, // do not trust request ids sent by strangers (log forging)
    requestTimeout: 5 * 60_000, // slow-connection attacks cannot hold a request open forever
    connectionTimeout: 30_000,
    keepAliveTimeout: 75_000,
    forceCloseConnections: 'idle',
  });

  // Lets a test list every route (to prove that each private route asks for a login).
  if (opts.onRoute) app.addHook('onRoute', opts.onRoute);

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate('deps', deps);

  setupErrors(app);
  await setupSecurity(app, deps);
  setupAuth(app, deps);

  // Uploaded files. Locked down: only our own file names, never run as a page, never sniffed.
  const root = resolve(config.uploadDir);
  mkdirSync(root, { recursive: true });
  await app.register(fastifyStatic, {
    root,
    prefix: '/uploads/',
    index: false,
    list: false,
    redirect: false,
    dotfiles: 'deny',
    decorateReply: false,
    allowedPath: (path) => MEDIA_PATH.test(path),
    maxAge: '1y', // names are random and files never change, so browsers may keep them
    immutable: true,
    setHeaders: (res) => {
      res.header('X-Content-Type-Options', 'nosniff');
      res.header('Content-Security-Policy', "default-src 'none'; sandbox");
      res.header('Cross-Origin-Resource-Policy', 'cross-origin'); // the web app may live on another address
    },
  });

  await app.register(
    async (v1) => {
      // Personal data must never be kept by a browser cache or a shared proxy.
      v1.addHook('onSend', async (_req, reply) => {
        reply.header('Cache-Control', 'no-store');
      });
      await v1.register(authRoutes, { prefix: '/auth' });
      await v1.register(userRoutes); // /me, /users/...
      await v1.register(profileRoutes); // /me/work-history, /me/cv-links, /features
      await v1.register(publicRoutes, { prefix: '/public' }); // no login: a private CV link and the QR page
      await v1.register(postRoutes); // /feed, /posts/..., /replies/...
      await v1.register(tagRoutes, { prefix: '/tags' });
      await v1.register(searchRoutes, { prefix: '/search' });
      await v1.register(storyRoutes, { prefix: '/stories' });
      await v1.register(groupRoutes, { prefix: '/groups' });
      await v1.register(friendRoutes, { prefix: '/friends' });
      await v1.register(chatRoutes, { prefix: '/chats' });
      await v1.register(notificationRoutes, { prefix: '/notifications' });
      await v1.register(reportRoutes, { prefix: '/reports' });
      await v1.register(jobRoutes, { prefix: '/jobs' });
      await v1.register(companyRoutes, { prefix: '/companies' });
      await v1.register(serviceRoutes, { prefix: '/services' });
      await v1.register(bookingRoutes, { prefix: '/bookings' });
      await v1.register(cvRoutes, { prefix: '/cv' });
      await v1.register(trustRoutes); // papers, checks, references, staff: each part only when its FEATURE_ switch is on
      await v1.register(uploadRoutes, { prefix: '/uploads' });
    },
    { prefix: '/v1' },
  );
  await app.register(healthRoutes);

  return app;
}
