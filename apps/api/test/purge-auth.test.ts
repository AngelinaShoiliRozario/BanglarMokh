import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '../src/lib/ids.js';
import { purgeAuthRows } from '../src/lib/purge-auth.js';
import { addSeconds, nowIso } from '../src/lib/time.js';
import { createTestApp, signUp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('old login rows are deleted', () => {
  it('removes refresh tokens whose time is over and old login codes, and keeps everything that is still needed', async () => {
    const person = await signUp(t);
    const now = nowIso();
    const session = (hash: string, expiresAt: string, revokedAt: string | null) =>
      t.deps.db.auth.sessions.insert({ id: newId(), userId: person.id, familyId: newId(), tokenHash: hash, userAgent: null, expiresAt, revokedAt, createdAt: now });
    await session('over'.padEnd(64, '0'), addSeconds(now, -60), null); // time is over
    await session('over-revoked'.padEnd(64, '0'), addSeconds(now, -60), addSeconds(now, -3600)); // over and cancelled
    await session('cancelled'.padEnd(64, '0'), addSeconds(now, 3600), addSeconds(now, -5)); // cancelled, still inside its time
    await session('alive'.padEnd(64, '0'), addSeconds(now, 3600), null);

    const code = (id: string, createdAt: string) =>
      t.deps.db.auth.otp.insert({ id, phoneHash: 'h'.repeat(64), codeHash: 'c'.repeat(64), attempts: 0, expiresAt: addSeconds(createdAt, 300), consumedAt: null, createdAt });
    const oldCode = newId();
    const freshCode = newId();
    await code(oldCode, addSeconds(now, -3 * 86400));
    await code(freshCode, addSeconds(now, -3600));

    await purgeAuthRows(t.deps);

    const has = async (hash: string) => (await t.deps.db.auth.sessions.byTokenHash(hash.padEnd(64, '0'))) !== undefined;
    expect(await has('over')).toBe(false);
    expect(await has('over-revoked')).toBe(false);
    // A cancelled token must stay until its own time is over: showing it again is how a stolen copy is noticed.
    expect(await has('cancelled')).toBe(true);
    expect(await has('alive')).toBe(true);
    expect(await t.deps.db.auth.otp.byId(oldCode)).toBeUndefined();
    expect(await t.deps.db.auth.otp.byId(freshCode)).toBeDefined();
    // the person who is logged in is not touched
    const refreshed = await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', cookies: { bm_rt: person.refreshCookie } });
    expect(refreshed.statusCode).toBe(200);
  });
});
