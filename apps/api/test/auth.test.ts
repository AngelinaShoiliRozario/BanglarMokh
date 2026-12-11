import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { caller, createTestApp, nextPtNumber, signUp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
  t.app.inject({ method: 'POST', url, payload: JSON.stringify(payload), headers: { 'content-type': 'application/json', ...headers } });

describe('login with a phone code (OTP)', () => {
  it('creates an account, sets a safe cookie, and returns a working token', async () => {
    const number = nextPtNumber();
    const req = await post('/v1/auth/otp/request', { country: 'PT', number });
    expect(req.statusCode).toBe(200);
    const { challengeId, devCode, resendInSec } = req.json();
    expect(devCode).toMatch(/^\d{6}$/);
    expect(resendInSec).toBeGreaterThan(0);
    // the code was sent by SMS, and the number was masked in logs (the fake keeps the full text for us)
    expect(t.sms.sent.at(-1)?.message).toContain(devCode);

    const ver = await post('/v1/auth/otp/verify', { country: 'PT', number, challengeId, code: devCode });
    expect(ver.statusCode).toBe(200);
    const body = ver.json();
    expect(body.isNewUser).toBe(true);
    expect(body.user.onboarded).toBe(false);
    // the phone number never comes back: no field is called "phone", and the digits are nowhere in the answer
    // (the word "phone" may be the NAME of a trust tick, "level":"phone", so only the field names are checked)
    const fieldNames = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(fieldNames) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...fieldNames(x)]) : []);
    expect(fieldNames(body).filter((k) => /phone/i.test(k))).toEqual([]);
    expect(JSON.stringify(body)).not.toContain(number);

    const cookie = ver.cookies.find((c) => c.name === 'bm_rt')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    expect(cookie.path).toBe('/v1/auth');

    const me = await caller(t.app, body.accessToken)('GET', '/v1/me');
    expect(me.status).toBe(200);
    expect(me.json.id).toBe(body.user.id);
  });

  it('logging in again with the same number gives the same account', async () => {
    const a = await signUp(t, { name: 'Same Person' });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 61_000); // wait out the "ask again later" timer
      const req = await post('/v1/auth/otp/request', { country: 'PT', number: a.number });
      expect(req.statusCode).toBe(200);
      const { challengeId, devCode } = req.json();
      const ver = await post('/v1/auth/otp/verify', { country: 'PT', number: a.number, challengeId, code: devCode });
      expect(ver.statusCode).toBe(200);
      expect(ver.json().isNewUser).toBe(false);
      expect(ver.json().user.id).toBe(a.id);
      expect(ver.json().user.onboarded).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a wrong code, a used code, a code for another number, and bad phone numbers', async () => {
    const number = nextPtNumber();
    const { challengeId, devCode } = (await post('/v1/auth/otp/request', { country: 'PT', number })).json();
    const wrong = devCode === '000000' ? '111111' : '000000';
    const bad = await post('/v1/auth/otp/verify', { country: 'PT', number, challengeId, code: wrong });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('invalid_code');

    const other = await post('/v1/auth/otp/verify', { country: 'PT', number: nextPtNumber(), challengeId, code: devCode });
    expect(other.statusCode).toBe(400); // same answer as "wrong code": attackers learn nothing

    expect((await post('/v1/auth/otp/verify', { country: 'PT', number, challengeId, code: devCode })).statusCode).toBe(200);
    expect((await post('/v1/auth/otp/verify', { country: 'PT', number, challengeId, code: devCode })).statusCode).toBe(400); // used once only

    expect((await post('/v1/auth/otp/request', { country: 'PT', number: '123456' })).json().error.code).toBe('invalid_phone');
    expect((await post('/v1/auth/otp/request', { country: 'FR', number: '912345678' })).statusCode).toBe(400);
  });

  it('locks a code after too many wrong tries, even if the right code comes later', async () => {
    const number = nextPtNumber();
    const { challengeId, devCode } = (await post('/v1/auth/otp/request', { country: 'PT', number })).json();
    const wrong = devCode === '000000' ? '111111' : '000000';
    let last = 0;
    for (let i = 0; i < 6; i++) last = (await post('/v1/auth/otp/verify', { country: 'PT', number, challengeId, code: wrong })).statusCode;
    expect(last).toBe(429);
    expect((await post('/v1/auth/otp/verify', { country: 'PT', number, challengeId, code: devCode })).statusCode).toBe(429);
  });

  it('makes people wait before asking for another code', async () => {
    const number = nextPtNumber();
    expect((await post('/v1/auth/otp/request', { country: 'PT', number })).statusCode).toBe(200);
    const again = await post('/v1/auth/otp/request', { country: 'PT', number });
    expect(again.statusCode).toBe(429);
    expect(again.json().error.code).toBe('rate_limited');
  });

  it('never echoes the code when DEV_OTP_ECHO is off', async () => {
    const off = await createTestApp({ DEV_OTP_ECHO: 'false' });
    const res = await off.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { country: 'PT', number: nextPtNumber() } });
    expect(res.statusCode).toBe(200);
    expect(res.json().devCode).toBeUndefined();
    await off.close();
  });
});

describe('tokens', () => {
  it('rejects missing, garbage, wrong-key, wrong-audience and "alg none" tokens', async () => {
    const p = await signUp(t);
    expect((await caller(t.app, null)('GET', '/v1/me')).status).toBe(401);
    expect((await caller(t.app, 'abc.def.ghi')('GET', '/v1/me')).status).toBe(401);

    const evilKey = new TextEncoder().encode('not-the-real-key-not-the-real-key-123');
    const forged = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(p.id).setIssuer('banglarmokh').setAudience('banglarmokh-web').setExpirationTime('5m').sign(evilKey);
    expect((await caller(t.app, forged)('GET', '/v1/me')).status).toBe(401);

    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: p.id, iss: 'banglarmokh', aud: 'banglarmokh-web', exp: 9999999999 })).toString('base64url')}.`;
    expect((await caller(t.app, unsigned)('GET', '/v1/me')).status).toBe(401);

    const wrongAud = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(p.id).setIssuer('banglarmokh').setAudience('someone-else').setExpirationTime('5m').sign(t.deps.config.keys.jwt);
    expect((await caller(t.app, wrongAud)('GET', '/v1/me')).status).toBe(401);

    const expired = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(p.id).setIssuer('banglarmokh').setAudience('banglarmokh-web').setIssuedAt(1).setExpirationTime(60).sign(t.deps.config.keys.jwt);
    expect((await caller(t.app, expired)('GET', '/v1/me')).status).toBe(401);
  });

  it('rotates refresh tokens, refuses a copied old one, and cancels the whole login if it is replayed later', async () => {
    const p = await signUp(t);
    const refresh = (cookie: string) => t.app.inject({ method: 'POST', url: '/v1/auth/refresh', cookies: { bm_rt: cookie } });
    const cookieOf = (r: Awaited<ReturnType<typeof refresh>>) => r.cookies.find((c) => c.name === 'bm_rt')!.value;

    const first = await refresh(p.refreshCookie);
    expect(first.statusCode).toBe(200);
    const t1 = cookieOf(first);
    expect(t1).not.toBe(p.refreshCookie);
    expect((await caller(t.app, first.json().accessToken)('GET', '/v1/me')).status).toBe(200);

    // the first token again, right away (two browser tabs): refused, but the newer login keeps working
    expect((await refresh(p.refreshCookie)).statusCode).toBe(401);
    const second = await refresh(t1);
    expect(second.statusCode).toBe(200);
    const t2 = cookieOf(second);

    // much later somebody shows the very first token again. It was copied. Every login of this family is cancelled.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 60_000);
      expect((await refresh(p.refreshCookie)).statusCode).toBe(401);
    } finally {
      vi.useRealTimers();
    }
    expect((await refresh(t2)).statusCode).toBe(401); // even the newest, honest token is now dead
  });

  it('refuses refresh without a cookie, and from another website (CSRF guard)', async () => {
    const p = await signUp(t);
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/refresh' })).statusCode).toBe(401);
    const evil = await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', cookies: { bm_rt: p.refreshCookie }, headers: { origin: 'https://evil.example' } });
    expect(evil.statusCode).toBe(403);
    expect(evil.json().error.code).toBe('bad_origin');
  });

  it('logout cancels the refresh token', async () => {
    const p = await signUp(t);
    const out = await t.app.inject({ method: 'POST', url: '/v1/auth/logout', cookies: { bm_rt: p.refreshCookie } });
    expect(out.statusCode).toBe(200);
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', cookies: { bm_rt: p.refreshCookie } })).statusCode).toBe(401);
  });

  it('cuts off a deleted account at once, even with a valid token', async () => {
    const p = await signUp(t);
    expect((await p.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await p.call('GET', '/v1/me')).status).toBe(401);
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/refresh', cookies: { bm_rt: p.refreshCookie } })).statusCode).toBe(401);
  });
});
