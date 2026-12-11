import type { Deps } from '../types.js';
import { addSeconds, nowIso } from './time.js';

/**
 * Old login rows are deleted, so the database does not grow for ever and old hashes are not kept without a reason.
 *  - Refresh tokens whose time is over. All tokens of one login end together (10 days at most), so nothing that is still needed goes.
 *  - Login codes older than 2 days. Every limit on codes looks back 24 hours at most.
 * server.ts runs it every hour.
 */
export async function purgeAuthRows(deps: Deps, at: string = nowIso()): Promise<void> {
  await deps.db.auth.sessions.purgeExpired(at);
  await deps.db.auth.otp.purgeOlderThan(addSeconds(at, -2 * 86400));
}
