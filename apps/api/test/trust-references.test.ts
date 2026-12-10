import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { smsSafeName } from '../src/modules/trust/references.js';
import { SmsError } from '../src/providers/sms.js';
import { caller, createTestApp, nextBdNumber, nextPtNumber, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_REFERENCES: 'true', CORS_ORIGINS: 'https://app.example.test' });
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  vi.useRealTimers();
});

let jobCounter = 0;
async function work(p: Person, employer = `Farm ${(jobCounter += 1)} Lda`, title = 'Fruit picker') {
  const r = await p.call('POST', '/v1/me/work-history', { title, employer, city: 'Odemira', startMonth: '2023-03', endMonth: '2024-02' });
  expect(r.status).toBe(201);
  return r.json as { id: string; employer: string };
}
const ask = (p: Person, workId: string, over: Record<string, unknown> = {}) =>
  p.call('POST', '/v1/me/references', { workId, refereeName: 'Maria Santos', country: 'PT', number: nextPtNumber(), ...over });
/** The link that was sent by SMS to the referee, and the secret in it. */
const lastLink = () => {
  const sms = t.sms.sent[t.sms.sent.length - 1]!;
  const url = /(https:\/\/\S+)/.exec(sms.message)![1]!;
  return { to: sms.to, message: sms.message, url, token: url.split('/r/')[1]! };
};
const open = (token: string) => t.app.inject({ method: 'GET', url: `/v1/public/references/${token}` });
const answer = (token: string, body: Record<string, unknown>) =>
  t.app.inject({ method: 'POST', url: `/v1/public/references/${token}`, headers: { 'content-type': 'application/json' }, payload: JSON.stringify(body) });
const YES = { answer: 'confirm', relation: 'manager', knowsPerson: true, datesOk: true, notFamily: true };

async function relogin(p: Person) {
  const req = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { country: p.country, number: p.number } });
  const { challengeId, devCode } = req.json();
  const ver = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { country: p.country, number: p.number, challengeId, code: devCode } });
  return caller(t.app, ver.json().accessToken);
}

describe('the name in the SMS', () => {
  it('keeps letters, spaces, hyphens and apostrophes only, so a name cannot carry a web address', () => {
    expect(smsSafeName('Rahim Uddin')).toBe('Rahim Uddin');
    expect(smsSafeName("João D'Arc-Silva")).toBe("João D'Arc-Silva");
    expect(smsSafeName('Win now evil.example/pay?x=1')).toBe('Win now evilexamplepayx');
    expect(smsSafeName('http://evil.test')).toBe('httpeviltest');
    expect(smsSafeName('  A   B  ')).toBe('A B');
    expect(smsSafeName('1234')).toBe('Someone');
    expect(smsSafeName('x'.repeat(100)).length).toBe(40);
  });
});

describe('asking for a reference', () => {
  it('sends one SMS with a link, keeps no phone number, and shows the request with its end date', async () => {
    const p = await signUp(t, { name: 'Reference Asker' });
    const w = await work(p);
    const number = nextPtNumber();
    const before = t.sms.sent.length;
    const r = await ask(p, w.id, { number, refereeName: 'Maria Santos' });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ workId: w.id, employer: w.employer, refereeName: 'Maria Santos', status: 'sent', relation: null, confirmedAt: null });
    const days = (Date.parse(r.json.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThan(14.1);

    expect(t.sms.sent).toHaveLength(before + 1);
    const link = lastLink();
    expect(link.to).toBe(`+351${number}`);
    expect(link.url.startsWith('https://app.example.test/r/')).toBe(true);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{30,64}$/);
    expect(link.message).toContain('Reference Asker');
    expect(link.message).not.toMatch(/[^\x20-\x7e]/); // plain letters: one cheap SMS

    const row = (await t.deps.db.checks.references.listOf(p.id))[0]!;
    const stored = JSON.stringify(await t.deps.db.checks.references.byTokenHash((await import('../src/modules/trust/references.js')).hashReferenceToken(link.token)));
    expect(stored).not.toContain(number); // only a keyed hash of the phone
    expect(stored).not.toContain(link.token); // only a hash of the secret
    expect(row.status).toBe('sent');

    const mine = (await p.call('GET', '/v1/me/references')).json;
    expect(mine).toMatchObject({ confirmed: 0, needed: 2 });
    expect(mine.items).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toMatch(new RegExp(`${number}|${link.token}|refereeHash|tokenHash`));
  });

  it('works for a Bangladeshi number too, and refuses a bad number, a landline, a number of another country and your own number', async () => {
    const p = await signUp(t);
    const w = await work(p);
    expect((await ask(p, w.id, { country: 'BD', number: nextBdNumber() })).status).toBe(201);
    const w2 = await work(p);
    expect((await ask(p, w2.id, { number: '123' })).status).toBe(400); // far too short: the contract refuses it
    expect((await ask(p, w2.id, { number: '1234567' })).json.error.code).toBe('invalid_phone');
    expect((await ask(p, w2.id, { number: '213456789' })).json.error.code).toBe('invalid_phone'); // a Portuguese landline
    expect((await ask(p, w2.id, { country: 'BD', number: nextPtNumber() })).json.error.code).toBe('invalid_phone');
    expect((await ask(p, w2.id, { country: p.country, number: p.number })).json.error.code).toBe('own_number');
    expect((await ask(p, w2.id, { refereeName: 'x' })).status).toBe(400);
    expect((await ask(p, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    const other = await signUp(t);
    expect((await ask(other, w2.id)).status).toBe(404); // not their job
  });

  it('allows one reference for each company and for each job, and one phone only once', async () => {
    const p = await signUp(t);
    const a1 = await work(p, 'Same Farm Lda', 'Picker');
    const a2 = await work(p, '  same farm lda ', 'Driver');
    const b = await work(p, 'Other Farm Lda');
    const number = nextPtNumber();
    expect((await ask(p, a1.id, { number })).status).toBe(201);
    expect((await ask(p, a1.id)).json.error.code).toBe('work_has_reference');
    expect((await ask(p, a2.id)).json.error.code).toBe('employer_has_reference'); // the same company, written another way
    expect((await ask(p, b.id, { number })).json.error.code).toBe('phone_used'); // the same person cannot confirm two jobs
    expect((await ask(p, b.id)).status).toBe(201);
  });

  it('keeps at most 6 references for one person', async () => {
    const p = await signUp(t);
    for (let i = 0; i < 6; i += 1) expect((await ask(p, (await work(p)).id)).status).toBe(201);
    expect((await ask(p, (await work(p)).id)).json.error.code).toBe('too_many_references');
  });

  it('does not let one phone be flooded: 3 requests a week from all people together', async () => {
    const number = nextPtNumber();
    for (let i = 0; i < 3; i += 1) {
      const p = await signUp(t);
      expect((await ask(p, (await work(p)).id, { number })).status).toBe(201);
    }
    const fourth = await signUp(t);
    const r = await ask(fourth, (await work(fourth)).id, { number });
    expect(r.status).toBe(429);
    expect((await fourth.call('GET', '/v1/me/references')).json.items).toEqual([]);
  });

  it('shares the daily SMS budget with the login codes', async () => {
    const small = await createTestApp({ FEATURE_REFERENCES: 'true', SMS_DAILY_LIMIT: '2' });
    try {
      const p = await signUp(small); // one login code
      const w = (await p.call('POST', '/v1/me/work-history', { title: 'Picker', employer: 'Budget Farm', city: '', startMonth: '2023-01', endMonth: null })).json;
      const w2 = (await p.call('POST', '/v1/me/work-history', { title: 'Cook', employer: 'Budget Cafe', city: '', startMonth: '2023-01', endMonth: null })).json;
      const send = (id: string) => p.call('POST', '/v1/me/references', { workId: id, refereeName: 'Ana Costa', country: 'PT', number: nextPtNumber() });
      expect((await send(w.id)).status).toBe(201); // 2 of 2
      const over = await send(w2.id);
      expect(over.status).toBe(503);
      expect(over.json.error.code).toBe('sms_limit');
    } finally {
      await small.close();
    }
  });

  it('says so, and keeps nothing, when the SMS could not be sent', async () => {
    const p = await signUp(t);
    const w = await work(p);
    const real = t.deps.sms;
    t.deps.sms = { send: async () => { throw new SmsError('network', 'down'); } };
    try {
      const r = await ask(p, w.id);
      expect(r.status).toBe(503);
      expect(r.json.error.code).toBe('sms_failed');
    } finally {
      t.deps.sms = real;
    }
    expect((await p.call('GET', '/v1/me/references')).json.items).toEqual([]);
    expect((await ask(p, w.id)).status).toBe(201); // the job is free to ask again
  });
});

describe('the page of the person who is asked (no login)', () => {
  it('shows only the name, the job, the dates and the last day to answer', async () => {
    const p = await signUp(t, { name: 'Page Person' });
    const w = await work(p, 'Page Farm Lda', 'Tractor driver');
    await ask(p, w.id);
    const { token } = lastLink();
    const res = await open(token);
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json()).sort()).toEqual(['employer', 'endMonth', 'expiresAt', 'personName', 'startMonth', 'title']);
    expect(res.json()).toMatchObject({ personName: 'Page Person', title: 'Tractor driver', employer: 'Page Farm Lda', startMonth: '2023-03', endMonth: '2024-02' });
    expect(res.headers['x-robots-tag']).toContain('noindex');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('gives the same "not found" for a made-up secret, and refuses a secret of the wrong shape', async () => {
    expect((await open('A'.repeat(32))).statusCode).toBe(404);
    expect((await answer('A'.repeat(32), YES)).statusCode).toBe(404);
    expect((await open('short')).statusCode).toBe(400);
    expect((await open('has.dots.in.it.and.more.than.thirty.chars')).statusCode).toBe(400);
  });

  it('confirms the job: the person gets the confirmed mark and a message; the link works once', async () => {
    const p = await signUp(t);
    const w = await work(p, 'Confirm Farm Lda');
    await ask(p, w.id, { refereeName: 'Joaquim Pires' });
    const { token } = lastLink();
    expect((await p.call('GET', '/v1/me/work')).json.history.find((h: { id: string }) => h.id === w.id).confirmed).toBe(false);
    expect((await answer(token, { answer: 'confirm' })).statusCode).toBe(400); // needs how they know the person and the three sentences
    expect((await answer(token, { ...YES, notFamily: false })).statusCode).toBe(400); // family is not a reference
    expect((await answer(token, { ...YES, relation: 'cousin' })).statusCode).toBe(400);
    expect((await answer(token, YES)).statusCode).toBe(200);
    expect((await answer(token, YES)).statusCode).toBe(404); // only the first answer counts
    expect((await open(token)).statusCode).toBe(404);

    const mine = (await p.call('GET', '/v1/me/references')).json;
    expect(mine).toMatchObject({ confirmed: 1, items: [{ status: 'confirmed', relation: 'manager' }] });
    expect(mine.items[0].confirmedAt).toBeTruthy();
    expect((await p.call('GET', '/v1/me/work')).json.history.find((h: { id: string }) => h.id === w.id).confirmed).toBe(true);
    const note = (await p.call('GET', '/v1/notifications')).json.items.find((n: { type: string }) => n.type === 'reference_answer');
    expect(note).toMatchObject({ data: { status: 'confirmed', company: 'Confirm Farm Lda', name: 'Joaquim Pires' }, actor: null });
  });

  it('declines without the three sentences; the person can then ask someone else for the same job', async () => {
    const p = await signUp(t);
    const w = await work(p, 'Decline Farm Lda');
    await ask(p, w.id);
    expect((await answer(lastLink().token, { answer: 'decline' })).statusCode).toBe(200);
    expect((await p.call('GET', '/v1/me/references')).json).toMatchObject({ confirmed: 0, items: [{ status: 'declined' }] });
    expect((await p.call('GET', '/v1/me/work')).json.history[0].confirmed).toBe(false);
    expect((await p.call('GET', '/v1/notifications')).json.items.find((n: { type: string }) => n.type === 'reference_answer').data.status).toBe('declined');
    expect((await ask(p, w.id)).status).toBe(201);
  });

  it('stops working after 14 days, and the list says "expired"', async () => {
    const p = await signUp(t);
    await ask(p, (await work(p)).id);
    const { token } = lastLink();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 15 * 86_400_000 });
    expect((await open(token)).statusCode).toBe(404);
    expect((await answer(token, YES)).statusCode).toBe(404);
    const call = await relogin(p);
    expect((await call('GET', '/v1/me/references')).json.items[0].status).toBe('expired');
  });

  it('stops working when the person takes the request back, or when their account is closed', async () => {
    const p = await signUp(t);
    await ask(p, (await work(p)).id);
    const first = lastLink();
    const id = (await p.call('GET', '/v1/me/references')).json.items[0].id;
    expect((await p.call('DELETE', `/v1/me/references/${id}`)).status).toBe(200);
    expect((await p.call('DELETE', `/v1/me/references/${id}`)).status).toBe(404);
    expect((await open(first.token)).statusCode).toBe(404);

    await ask(p, (await work(p)).id);
    const second = lastLink();
    await t.deps.db.users.suspend(p.id, new Date().toISOString());
    expect((await open(second.token)).statusCode).toBe(404);
    expect((await answer(second.token, YES)).statusCode).toBe(404);
  });
});

describe('the "References" tick', () => {
  const confirm = async (p: Person, employer: string) => {
    expect((await ask(p, (await work(p, employer)).id)).status).toBe(201);
    expect((await answer(lastLink().token, YES)).statusCode).toBe(200);
  };

  it('needs two confirmed references from two companies, and shows the day of the second', async () => {
    const p = await signUp(t);
    await confirm(p, 'Tick Farm One Lda');
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toEqual(['phone']);
    await confirm(p, 'Tick Farm Two Lda');
    const ticks = (await p.call('GET', '/v1/me')).json.trust as Array<{ level: string; at: string }>;
    expect(ticks.map((x) => x.level)).toEqual(['phone', 'trusted']);
    expect(ticks[1]!.at.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
    // A stranger sees the tick too (it is a fact about trust, never a name or a number).
    const stranger = await signUp(t);
    expect((await stranger.call('GET', `/v1/users/${p.id}`)).json.trust.map((x: { level: string }) => x.level)).toContain('trusted');
  });

  it('is lost when a reference is removed, and when the job text is changed (the reference was about the old text)', async () => {
    const p = await signUp(t);
    await confirm(p, 'Edit Farm One Lda');
    await confirm(p, 'Edit Farm Two Lda');
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toContain('trusted');
    const items = (await p.call('GET', '/v1/me/references')).json.items as Array<{ id: string; workId: string }>;
    const firstJob = items[1]!; // the oldest is last
    expect((await p.call('PUT', `/v1/me/work-history/${firstJob.workId}`, { title: 'Boss', employer: 'Edit Farm One Lda', city: '', startMonth: '2023-03', endMonth: null })).status).toBe(200);
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).not.toContain('trusted');
    expect((await p.call('GET', '/v1/me/references')).json).toMatchObject({ confirmed: 1 });
    expect((await p.call('GET', '/v1/me/work')).json.history.find((h: { id: string }) => h.id === firstJob.workId).confirmed).toBe(false);
  });

  it('a removed confirmation also removes the "confirmed" mark of the job', async () => {
    const p = await signUp(t);
    const w = await work(p, 'Remove Farm Lda');
    await ask(p, w.id);
    await answer(lastLink().token, YES);
    const id = (await p.call('GET', '/v1/me/references')).json.items[0].id;
    expect((await p.call('DELETE', `/v1/me/references/${id}`)).status).toBe(200);
    expect((await p.call('GET', '/v1/me/work')).json.history[0].confirmed).toBe(false);
  });
});

describe('only with the switch on, and only for the owner', () => {
  it('asks a login for the person\'s own routes and needs none for the link page', async () => {
    const anon = caller(t.app, null);
    expect((await anon('GET', '/v1/me/references')).status).toBe(401);
    expect((await anon('POST', '/v1/me/references', {})).status).toBe(401);
    expect((await anon('DELETE', '/v1/me/references/00000000-0000-4000-8000-000000000000')).status).toBe(401);
  });

  it('keeps one person\'s references from another person', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await ask(a, (await work(a)).id);
    const id = (await a.call('GET', '/v1/me/references')).json.items[0].id;
    expect((await b.call('DELETE', `/v1/me/references/${id}`)).status).toBe(404);
    expect((await b.call('GET', '/v1/me/references')).json.items).toEqual([]);
    expect((await a.call('GET', '/v1/me/references')).json.items).toHaveLength(1);
  });

  it('has no reference routes and no tick while the switch is off', async () => {
    const off = await createTestApp();
    try {
      const p = await signUp(off);
      expect((await p.call('GET', '/v1/me/references')).status).toBe(404);
      expect((await off.app.inject({ method: 'GET', url: `/v1/public/references/${'A'.repeat(32)}` })).statusCode).toBe(404);
      expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toEqual(['phone']);
    } finally {
      await off.close();
    }
  });
});
