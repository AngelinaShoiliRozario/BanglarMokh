import type { FastifyInstance, FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import { unauthorized } from '../lib/errors.js';
import { nowIso } from '../lib/time.js';
import type { Deps } from '../types.js';

const ISSUER = 'banglarmokh';
const AUDIENCE = 'banglarmokh-web';

export async function signAccessToken(deps: Deps, userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${deps.config.accessTtlSec}s`)
    .sign(deps.config.keys.jwt);
}

/** Adds app.authenticate (use it as an onRequest hook on every route that needs a logged-in person). */
export function setupAuth(app: FastifyInstance, deps: Deps): void {
  app.decorateRequest('userId', '');
  const lastTouch = new Map<string, number>();

  app.decorate('authenticate', async (req: FastifyRequest) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) throw unauthorized();
    let userId: string;
    try {
      const { payload } = await jwtVerify(header.slice(7), deps.config.keys.jwt, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'], // never accept "none" or other algorithms
      });
      if (!payload.sub) throw new Error('no subject');
      userId = payload.sub;
    } catch {
      throw unauthorized('Your session has ended. Please log in again.');
    }
    // Check the account on every request, so a suspended or deleted person is cut off at once.
    const user = await deps.db.users.byId(userId);
    if (!user || user.status !== 'active') throw unauthorized();
    req.userId = userId;

    // "Active now" dot: update at most once a minute per person.
    const t = Date.now();
    if (t - (lastTouch.get(userId) ?? 0) > 60_000) {
      lastTouch.set(userId, t);
      void deps.db.users.touchLastSeen(userId, nowIso()).catch(() => undefined);
    }
  });
}
