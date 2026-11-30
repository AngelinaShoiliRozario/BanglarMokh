import type { FastifyPluginAsync } from 'fastify';

/** For load balancers and uptime checks. No login, no details (nothing here helps an attacker). */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  // "Is the process alive?"
  app.get('/healthz', async () => ({ status: 'ok' }));

  // "Can it reach the database?"
  app.get('/readyz', async (_req, reply) => {
    try {
      await app.deps.db.ping();
      return { status: 'ready' };
    } catch (err) {
      app.log.error({ err }, 'readiness check failed');
      return reply.status(503).send({ status: 'unavailable' });
    }
  });
};
