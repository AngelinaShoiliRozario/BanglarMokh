import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { caller, createTestApp, nextPtNumber, signUp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Routes that are allowed to work without a login. Everything else must say "401". */
const PUBLIC = new Set(['POST /v1/auth/otp/request', 'POST /v1/auth/otp/verify', 'POST /v1/auth/refresh', 'POST /v1/auth/logout', 'GET /healthz', 'GET /readyz', 'GET /v1/public/cv/:token', 'GET /v1/public/trust/:code']);
/** Public routes that exist only when a switch is on. The staff login is public because it is how a person of the team gets in (it has its own password, code, lock and limits). */
const PUBLIC_WHEN_ON = ['POST /v1/staff/login', 'GET /v1/public/references/:token', 'POST /v1/public/references/:token'];
const ALL_SWITCHES_ON = { FEATURE_PRIVATE_DOCUMENTS: 'true', FEATURE_VERIFICATION: 'true', FEATURE_COMPANY_CHECKS: 'true', FEATURE_REFERENCES: 'true' };

describe.each([
  { name: 'the new switches are off (as shipped)', env: {}, extra: [] as string[] },
  { name: 'every new switch is on', env: ALL_SWITCHES_ON, extra: PUBLIC_WHEN_ON },
])('every private route asks for a login: $name', ({ env, extra }) => {
  let app: TestApp;
  const allowed = new Set([...PUBLIC, ...extra]);
  beforeAll(async () => {
    app = await createTestApp(env);
  });
  afterAll(async () => {
    await app.close();
  });

  it('returns 401 without a token, for every route in the app', async () => {
    const uuid = '01a22c0d-4b6c-7379-9034-20cd0ac5de41';
    const real = app.routes.filter((r) => r.method !== 'HEAD' && r.method !== 'OPTIONS' && !r.url.startsWith('/uploads/'));
    expect(real.length).toBeGreaterThan(60); // the list really contains the whole API
    const open: string[] = [];
    for (const r of real) {
      const key = `${r.method} ${r.url}`;
      if (allowed.has(key)) continue;
      const url = r.url.replace(/:[A-Za-z]+/g, uuid);
      const res = await app.app.inject({ method: r.method as 'GET', url });
      if (res.statusCode !== 401) open.push(`${key} -> ${res.statusCode}`);
    }
    expect(open).toEqual([]);
  });

  it('knows which routes are public (so a new public route cannot appear by accident)', () => {
    const found = app.routes.filter((r) => allowed.has(`${r.method} ${r.url}`)).map((r) => `${r.method} ${r.url}`);
    expect(new Set(found)).toEqual(allowed);
  });

  it('has the staff, verification and company-check routes only when their switches are on', () => {
    const urls = app.routes.map((r) => r.url);
    const hasStaff = urls.some((u) => u.startsWith('/v1/staff/'));
    const hasChecks = urls.includes('/v1/companies/mine/checks');
    const hasVerification = urls.includes('/v1/me/verification');
    const switchedOn = Object.keys(env).length > 0;
    expect([hasStaff, hasChecks, hasVerification]).toEqual([switchedOn, switchedOn, switchedOn]);
  });
});

describe('browser protection', () => {
  it('sends strict security headers, and never lets private data be cached', async () => {
    const p = await signUp(t);
    const res = await p.call('GET', '/v1/me');
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'");
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['server']).toBeUndefined();
    const err = await caller(t.app, null)('GET', '/v1/me');
    expect(err.headers['cache-control']).toBe('no-store'); // errors too
  });

  it('lets only our own website call the API from a browser', async () => {
    const good = await t.app.inject({ method: 'GET', url: '/healthz', headers: { origin: 'http://localhost:5173' } });
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(good.headers['access-control-allow-credentials']).toBe('true');
    const evil = await t.app.inject({ method: 'GET', url: '/healthz', headers: { origin: 'https://evil.example' } });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const pre = await t.app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'PATCH', 'access-control-request-headers': 'authorization,content-type' } });
    expect(pre.statusCode).toBe(204);
    expect(pre.headers['access-control-allow-methods']).toMatch(/PATCH/);
    const evilPre = await t.app.inject({ method: 'OPTIONS', url: '/v1/me', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
    expect(evilPre.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('bad input', () => {
  it('turns every kind of mistake into the same simple error shape', async () => {
    const p = await signUp(t);
    const notFound = await p.call('GET', '/v1/nothing-here');
    expect(notFound).toMatchObject({ status: 404, json: { error: { code: 'not_found' } } });
    const bad = await p.call('POST', '/v1/posts', { kind: 'post' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.json)).toEqual(['error']);
    expect(bad.json.error.code).toBe('validation_error');
    expect(Array.isArray(bad.json.error.details)).toBe(true);
    const badJson = await t.app.inject({ method: 'POST', url: '/v1/posts', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'application/json' }, payload: '{"kind": ' });
    expect(badJson.statusCode).toBe(400);
    expect(badJson.json().error).toBeTruthy();
    const plain = await t.app.inject({ method: 'POST', url: '/v1/posts', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'text/plain' }, payload: 'hello' });
    expect(plain.statusCode).toBe(400); // text is read, then refused because it is not the expected JSON
    expect(plain.json().error.code).toBe('validation_error');
    const odd = await t.app.inject({ method: 'POST', url: '/v1/posts', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'application/xml' }, payload: '<a/>' });
    expect(odd.statusCode).toBe(415); // a format we do not understand at all
    expect(odd.json().error).toBeTruthy();
    expect((await p.call('PUT', '/v1/posts', {})).status).toBe(404); // a method that does not exist
    expect((await p.call('GET', '/v1/feed?limit=-1')).status).toBe(400);
    expect((await p.call('GET', '/v1/feed?limit=abc')).status).toBe(400);
    expect((await p.call('GET', '/v1/posts/not-a-uuid')).status).toBe(400);
  });

  it('refuses huge requests before reading them', async () => {
    const p = await signUp(t);
    const huge = JSON.stringify({ kind: 'post', audience: 'public', text: 'x'.repeat(200_000) });
    const res = await t.app.inject({ method: 'POST', url: '/v1/posts', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'application/json' }, payload: huge });
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toBeTruthy();
  });

  it('ignores fields people are not allowed to set (no "make myself admin")', async () => {
    const p = await signUp(t);
    const res = await p.call('PATCH', '/v1/me', {
      name: 'Normal Name', status: 'suspended', helpedCount: 9999, phoneHash: 'abc', id: crypto.randomUUID(), role: 'admin', deletedAt: '2020-01-01T00:00:00.000Z',
    });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ id: p.id, helpedCount: 0, name: 'Normal Name' });
    expect((await p.call('GET', '/v1/me')).status).toBe(200); // still active, nothing extra was written
  });

  it('rejects "prototype pollution" attempts outright', async () => {
    const p = await signUp(t);
    for (const payload of ['{"name":"Normal Name","__proto__":{"admin":true}}', '{"name":"Normal Name","constructor":{"prototype":{"admin":true}}}']) {
      const res = await t.app.inject({ method: 'PATCH', url: '/v1/me', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'application/json' }, payload });
      expect(res.statusCode, payload).toBe(400);
    }
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
  });

  it('treats SQL and HTML text as plain text', async () => {
    const p = await signUp(t, { name: "Robert'); DROP TABLE users;--" });
    const other = await signUp(t);
    expect((await other.call('GET', '/v1/users/search?q=robert')).json.items[0].name).toBe("Robert'); DROP TABLE users;--");
    expect((await other.call('GET', `/v1/users/search?q=${encodeURIComponent("' OR 1=1 --")}`)).json.items).toEqual([]);
    expect((await other.call('GET', `/v1/groups?q=${encodeURIComponent("' OR '1'='1")}`)).json.items).toEqual([]);
    const html = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    const post = await p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: html });
    expect(post.json.text).toBe(html); // stored as typed. The web app shows it as text, never as HTML.
    expect(post.headers['content-type']).toMatch(/^application\/json/);
    expect(post.headers['x-content-type-options']).toBe('nosniff');
    expect((await other.call('GET', '/v1/feed')).status).toBe(200); // the database is still there
  });

  it('never shows internal details when something breaks', async () => {
    const p = await signUp(t);
    const original = t.deps.db.groups.list;
    t.deps.db.groups.list = async () => {
      throw new Error('SECRET connection string postgres://admin:hunter2@db/prod');
    };
    try {
      const res = await p.call('GET', '/v1/groups');
      expect(res.status).toBe(500);
      expect(res.json).toEqual({ error: { code: 'internal_error', message: 'Something went wrong' } });
      expect(JSON.stringify(res.json)).not.toMatch(/hunter2|postgres|stack/);
    } finally {
      t.deps.db.groups.list = original;
    }
  });
});

describe('abuse limits', () => {
  it('slows down code requests per address, and answers in the normal error shape', async () => {
    const limited = await createTestApp({ RATE_LIMIT: 'true' });
    let last = { statusCode: 200, body: '' };
    for (let i = 0; i < 11; i++) {
      const r = await limited.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { country: 'PT', number: nextPtNumber() } });
      last = { statusCode: r.statusCode, body: r.body };
      if (i < 10) expect(r.statusCode, `request ${i + 1}`).toBe(200);
    }
    expect(last.statusCode).toBe(429);
    expect(JSON.parse(last.body).error.code).toBe('rate_limited');
    // health checks are never limited
    for (let i = 0; i < 300; i++) expect((await limited.app.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
    await limited.close();
  }, 60_000);

  it('limits how fast one person can post', async () => {
    const limited = await createTestApp({ RATE_LIMIT: 'true' });
    const p = await signUp(limited);
    let status = 201;
    let n = 0;
    while (status === 201 && n < 40) {
      n += 1;
      status = (await p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: `post ${n}` })).status;
    }
    expect(status).toBe(429);
    expect(n).toBe(31); // 30 allowed per hour
    await limited.close();
  }, 60_000);
});
