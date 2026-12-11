import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { hashCvToken } from '../src/modules/profile/service.js';
import { befriend, caller, createTestApp, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  vi.useRealTimers();
});

const anon = () => caller(t.app, null);

const WORK_CARD = {
  trade: 'Kitchen helper',
  skills: ['Cooking', 'Cleaning', 'cooking'],
  languages: [
    { name: 'Bangla', level: 'native' },
    { name: 'Portuguese', level: 'a2' },
  ],
  openToWork: { on: true, from: '2026-12-15', audience: 'everyone' },
};

async function worker(over: { name?: string } = {}): Promise<Person> {
  const p = await signUp(t, { name: over.name ?? 'Anika Rahman', city: 'Porto' });
  expect((await p.call('PATCH', '/v1/me', { ...WORK_CARD, bio: 'I cook and I help new people.' })).status).toBe(200);
  return p;
}

describe('the work card on the profile', () => {
  it('saves trade, skills, languages and "open to work", and removes repeated skills', async () => {
    const p = await signUp(t);
    const res = await p.call('PATCH', '/v1/me', WORK_CARD);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      trade: 'Kitchen helper',
      skills: ['Cooking', 'Cleaning'],
      languages: WORK_CARD.languages,
      openToWork: { on: true, from: '2026-12-15', audience: 'everyone' },
      workVisibility: 'friends',
    });
  });

  it('checks every field', async () => {
    const p = await signUp(t);
    const bad = async (body: unknown) => (await p.call('PATCH', '/v1/me', body)).status;
    expect(await bad({ trade: 'x' })).toBe(400);
    expect(await bad({ trade: 'x'.repeat(41) })).toBe(400);
    expect(await bad({ skills: Array.from({ length: 13 }, (_, i) => `Skill ${i}`) })).toBe(400);
    expect(await bad({ skills: ['x'] })).toBe(400);
    expect(await bad({ languages: [{ name: 'Portuguese', level: 'perfect' }] })).toBe(400);
    expect(await bad({ languages: Array.from({ length: 7 }, (_, i) => ({ name: `Lang ${i}`, level: 'a1' })) })).toBe(400);
    expect(await bad({ openToWork: { on: true, from: '2026-02-31', audience: 'everyone' } })).toBe(400);
    expect(await bad({ openToWork: { on: true, from: null, audience: 'friends' } })).toBe(400);
    expect(await bad({ workVisibility: 'public' })).toBe(400);
  });

  it('refuses a trade or skill that holds a document number or pretends to be a trust badge', async () => {
    const p = await signUp(t);
    expect((await p.call('PATCH', '/v1/me', { trade: 'Cook, passport N1234567' })).json.error.code).toBe('sensitive_data');
    expect((await p.call('PATCH', '/v1/me', { skills: ['Cooking', 'NIF 123456789'] })).json.error.code).toBe('sensitive_data');
    expect((await p.call('PATCH', '/v1/me', { trade: 'Verified electrician' })).json.error.code).toBe('reserved_name');
    expect((await p.call('PATCH', '/v1/me', { skills: ['Official BanglarMokh helper'] })).json.error.code).toBe('reserved_name');
  });

  it('clears "open to work" and the start date when the person turns it off', async () => {
    const p = await worker();
    await p.call('PATCH', '/v1/me', { openToWork: { on: false, from: '2026-12-15', audience: 'employers' } });
    expect((await p.call('GET', '/v1/me')).json.openToWork).toEqual({ on: false, from: null, audience: 'employers' });
  });
});

describe('who can see the work card', () => {
  it('strangers see only name, photo and city. A friend sees the work card. The person always sees it.', async () => {
    const a = await worker();
    const stranger = await signUp(t);
    const friend = await signUp(t);
    await befriend(a, friend);

    const s = (await stranger.call('GET', `/v1/users/${a.id}`)).json;
    expect(s).toMatchObject({ trade: null, skills: [], languages: [], bio: '', relation: 'none' });
    const f = (await friend.call('GET', `/v1/users/${a.id}`)).json;
    expect(f).toMatchObject({ trade: 'Kitchen helper', skills: ['Cooking', 'Cleaning'], languages: WORK_CARD.languages });
    const own = (await a.call('GET', `/v1/users/${a.id}`)).json;
    expect(own.trade).toBe('Kitchen helper');
  });

  it('a person can open the work card to everybody, and close it again', async () => {
    const a = await worker();
    const stranger = await signUp(t);
    await a.call('PATCH', '/v1/me', { workVisibility: 'everyone' });
    const open = (await stranger.call('GET', `/v1/users/${a.id}`)).json;
    expect(open).toMatchObject({ trade: 'Kitchen helper', languages: WORK_CARD.languages });
    // Opening the work card does not open the rest of the profile.
    expect(open).toMatchObject({ bio: '', district: null, area: null, speaks: null });
    await a.call('PATCH', '/v1/me', { workVisibility: 'friends' });
    expect((await stranger.call('GET', `/v1/users/${a.id}`)).json.trade).toBeNull();
  });

  it('keeps work history and training from strangers too (one rule for both calls)', async () => {
    const a = await worker();
    await a.call('POST', '/v1/me/work-history', { title: 'Kitchen helper', employer: 'Cantina Lisboa', startMonth: '2025-01' });
    await a.call('POST', '/v1/me/trainings', { kind: 'training', title: 'HACCP food safety', year: 2025 });
    const stranger = await signUp(t);
    const friend = await signUp(t);
    await befriend(a, friend);

    expect((await stranger.call('GET', `/v1/users/${a.id}/work`)).json).toEqual({ history: [], training: [] });
    const f = (await friend.call('GET', `/v1/users/${a.id}/work`)).json;
    expect(f.history).toHaveLength(1);
    expect(f.training).toHaveLength(1);
    await a.call('PATCH', '/v1/me', { workVisibility: 'everyone' });
    expect((await stranger.call('GET', `/v1/users/${a.id}/work`)).json.history).toHaveLength(1);
    // The call needs a login.
    expect((await anon()('GET', `/v1/users/${a.id}/work`)).status).toBe(401);
  });

  it('a person who blocked me looks like "not found"', async () => {
    const a = await worker();
    const b = await signUp(t);
    await a.call('POST', `/v1/users/${b.id}/block`);
    expect((await b.call('GET', `/v1/users/${a.id}/work`)).status).toBe(404);
  });

  it('shows the phone tick (with the sign-up date) to everybody, and nothing the person did not earn', async () => {
    const a = await signUp(t);
    const stranger = await signUp(t);
    const trust = (await stranger.call('GET', `/v1/users/${a.id}`)).json.trust;
    expect(trust).toHaveLength(1);
    expect(trust[0]).toMatchObject({ level: 'phone' });
    expect(trust[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // There is no way to set a tick yourself.
    const sneaky = await a.call('PATCH', '/v1/me', { trust: [{ level: 'id', at: '2026-01-01' }] });
    expect(sneaky.status).toBe(200);
    expect((await stranger.call('GET', `/v1/users/${a.id}`)).json.trust).toHaveLength(1);
  });
});

describe('"open to work"', () => {
  async function company(person: Person, verified: boolean) {
    const c = (await person.call('POST', '/v1/companies', { name: 'Harvest Lda', city: 'Alentejo', about: '' })).json;
    if (verified) await t.deps.db.companies.setVerified(c.id, new Date().toISOString());
  }

  it('follows the audience the person chose', async () => {
    const a = await worker();
    const stranger = await signUp(t);
    const checked = await signUp(t);
    const unchecked = await signUp(t);
    await company(checked, true);
    await company(unchecked, false);
    const see = async (p: Person) => (await p.call('GET', `/v1/users/${a.id}`)).json.openToWork;

    await a.call('PATCH', '/v1/me', { openToWork: { on: true, from: '2026-12-15', audience: 'everyone' } });
    expect(await see(stranger)).toMatchObject({ on: true, from: '2026-12-15' });

    await a.call('PATCH', '/v1/me', { openToWork: { on: true, from: '2026-12-15', audience: 'employers' } });
    expect(await see(stranger)).toBeNull();
    expect(await see(unchecked)).toBeNull(); // a company that nobody checked is not an "employer" here
    expect(await see(checked)).toMatchObject({ on: true });

    await a.call('PATCH', '/v1/me', { openToWork: { on: true, from: '2026-12-15', audience: 'nobody' } });
    expect(await see(checked)).toBeNull();
    expect(await see(a)).toMatchObject({ on: true, audience: 'nobody' }); // the person always sees their own setting
  });
});

describe('work history', () => {
  it('adds, changes and removes a job, newest first, and the job the person still has comes first', async () => {
    const a = await signUp(t);
    const old = await a.call('POST', '/v1/me/work-history', { title: 'Farm worker', employer: 'Quinta Sol', city: 'Alentejo', startMonth: '2022-03', endMonth: '2023-10' });
    expect(old.status).toBe(201);
    const current = await a.call('POST', '/v1/me/work-history', { title: 'Kitchen helper', employer: 'Cantina Lisboa', startMonth: '2024-02' });
    expect(current.json).toMatchObject({ endMonth: null, confirmed: false, city: '' });
    await a.call('POST', '/v1/me/work-history', { title: 'Cleaner', employer: 'Clean Lda', startMonth: '2024-06', endMonth: '2024-12' });

    const list = (await a.call('GET', '/v1/me/work')).json.history;
    expect(list.map((j: { title: string }) => j.title)).toEqual(['Kitchen helper', 'Cleaner', 'Farm worker']);

    const changed = await a.call('PUT', `/v1/me/work-history/${old.json.id}`, { title: 'Fruit picker', employer: 'Quinta Sol', city: 'Alentejo', startMonth: '2022-03', endMonth: '2023-10' });
    expect(changed.json.title).toBe('Fruit picker');
    expect((await a.call('DELETE', `/v1/me/work-history/${old.json.id}`)).status).toBe(200);
    expect((await a.call('GET', '/v1/me/work')).json.history).toHaveLength(2);
  });

  it('checks the dates and the texts', async () => {
    const a = await signUp(t);
    const post = async (body: Record<string, unknown>) => a.call('POST', '/v1/me/work-history', { title: 'Cook', employer: 'Cantina', startMonth: '2024-01', ...body });
    expect((await post({ startMonth: '2024-13' })).status).toBe(400);
    expect((await post({ startMonth: '24-01' })).status).toBe(400);
    expect((await post({ endMonth: '2023-12' })).status).toBe(400); // the end is before the start
    expect((await post({ title: 'C' })).status).toBe(400);
    expect((await post({ employer: 'Account number 123456789012' })).json.error.code).toBe('sensitive_data');
    expect((await post({ title: 'Verified cook' })).json.error.code).toBe('reserved_name');
  });

  it('only the owner can change or remove a job (the answer is "not found" for everybody else)', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const job = (await a.call('POST', '/v1/me/work-history', { title: 'Cook', employer: 'Cantina', startMonth: '2024-01' })).json;
    expect((await b.call('PUT', `/v1/me/work-history/${job.id}`, { title: 'Hacked', employer: 'Hacked', startMonth: '2024-01' })).status).toBe(404);
    expect((await b.call('DELETE', `/v1/me/work-history/${job.id}`)).status).toBe(404);
    expect((await a.call('GET', '/v1/me/work')).json.history[0].title).toBe('Cook');
  });

  it('allows at most 20 jobs', async () => {
    const a = await signUp(t);
    for (let i = 0; i < 20; i++) expect((await a.call('POST', '/v1/me/work-history', { title: `Job ${i + 10}`, employer: 'Firm', startMonth: '2020-01' })).status).toBe(201);
    const over = await a.call('POST', '/v1/me/work-history', { title: 'One too many', employer: 'Firm', startMonth: '2020-01' });
    expect(over.status).toBe(409);
    expect(over.json.error.code).toBe('too_many');
  });

  it('removes an employer\'s confirmation when the person changes the job (the employer confirmed the old text)', async () => {
    const a = await signUp(t);
    const job = (await a.call('POST', '/v1/me/work-history', { title: 'Cook', employer: 'Cantina', startMonth: '2024-01' })).json;
    const row = (await t.deps.db.profile.work.list(a.id))[0]!;
    // Staff or the (switched off) reference flow set this. There is no route for the person to set it.
    await t.deps.db.profile.work.insert({ ...row, id: '01a23052-0000-7000-8000-00000000c0c0', confirmedAt: new Date().toISOString() });
    const confirmedId = '01a23052-0000-7000-8000-00000000c0c0';
    expect((await a.call('GET', '/v1/me/work')).json.history.find((j: { id: string }) => j.id === confirmedId).confirmed).toBe(true);
    await a.call('PUT', `/v1/me/work-history/${confirmedId}`, { title: 'Head cook', employer: 'Cantina', startMonth: '2024-01' });
    expect((await a.call('GET', '/v1/me/work')).json.history.find((j: { id: string }) => j.id === confirmedId).confirmed).toBe(false);
    void job;
  });
});

describe('training and licences', () => {
  it('adds, changes and removes them, licences first', async () => {
    const a = await signUp(t);
    const haccp = await a.call('POST', '/v1/me/trainings', { kind: 'training', title: 'HACCP food safety', issuer: 'ACT', year: 2025 });
    expect(haccp.status).toBe(201);
    const licence = await a.call('POST', '/v1/me/trainings', { kind: 'licence', title: 'Driving licence B', validUntil: '2031-05-01' });
    expect(licence.json).toMatchObject({ year: null, issuer: '', validUntil: '2031-05-01' });
    const list = (await a.call('GET', '/v1/me/work')).json.training;
    expect(list.map((x: { title: string }) => x.title)).toEqual(['Driving licence B', 'HACCP food safety']);
    expect((await a.call('PUT', `/v1/me/trainings/${haccp.json.id}`, { kind: 'training', title: 'HACCP level 2', year: 2026 })).json.title).toBe('HACCP level 2');
    expect((await a.call('DELETE', `/v1/me/trainings/${licence.json.id}`)).status).toBe(200);
    expect((await a.call('GET', '/v1/me/work')).json.training).toHaveLength(1);
  });

  it('checks the fields and the owner', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    expect((await a.call('POST', '/v1/me/trainings', { kind: 'degree', title: 'Something' })).status).toBe(400);
    expect((await a.call('POST', '/v1/me/trainings', { kind: 'training', title: 'x' })).status).toBe(400);
    expect((await a.call('POST', '/v1/me/trainings', { kind: 'training', title: 'Course', year: 1850 })).status).toBe(400);
    expect((await a.call('POST', '/v1/me/trainings', { kind: 'licence', title: 'Licence', validUntil: '2031-02-30' })).status).toBe(400);
    const own = (await a.call('POST', '/v1/me/trainings', { kind: 'training', title: 'Course' })).json;
    expect((await b.call('PUT', `/v1/me/trainings/${own.id}`, { kind: 'training', title: 'Hacked' })).status).toBe(404);
    expect((await b.call('DELETE', `/v1/me/trainings/${own.id}`)).status).toBe(404);
  });
});

describe('the CV made from the profile', () => {
  it('has everything from the profile and the work card, and never a phone number', async () => {
    const a = await worker();
    await a.call('POST', '/v1/me/work-history', { title: 'Kitchen helper', employer: 'Cantina Lisboa', city: 'Lisbon', startMonth: '2024-02' });
    await a.call('POST', '/v1/me/trainings', { kind: 'training', title: 'HACCP food safety', year: 2025 });
    const doc = (await a.call('GET', '/v1/me/cv-document?lang=pt&tick=1')).json;
    expect(doc).toMatchObject({
      lang: 'pt',
      name: 'Anika Rahman',
      trade: 'Kitchen helper',
      city: 'Porto',
      about: 'I cook and I help new people.',
      phone: null,
      photoUrl: null,
      skills: ['Cooking', 'Cleaning'],
    });
    expect(doc.history).toHaveLength(1);
    expect(doc.history[0]).not.toHaveProperty('id');
    expect(doc.training[0]).toMatchObject({ title: 'HACCP food safety', year: 2025 });
    expect(doc.ticks).toHaveLength(1);
    expect(doc.trustCode).toMatch(/^[A-Za-z0-9_-]{20,64}$/);
  });

  it('leaves out the tick and the QR code when the person does not want them', async () => {
    const a = await worker();
    const doc = (await a.call('GET', '/v1/me/cv-document?lang=en&tick=0')).json;
    expect(doc).toMatchObject({ ticks: [], trustCode: null });
    expect((await a.call('GET', '/v1/me/cv-document?lang=fr')).status).toBe(400);
  });

  it('needs a login', async () => {
    expect((await anon()('GET', '/v1/me/cv-document')).status).toBe(401);
    expect((await anon()('GET', '/v1/me/cv-links')).status).toBe(401);
    expect((await anon()('POST', '/v1/me/cv-links', { lang: 'pt', days: 7, showPhoto: false, showTick: true })).status).toBe(401);
  });
});

describe('a private CV link', () => {
  const OPTIONS = { lang: 'pt', days: 7, showPhoto: false, showTick: true };

  it('is made with a secret that is shown once, and only its hash is saved', async () => {
    const a = await worker();
    const res = await a.call('POST', '/v1/me/cv-links', OPTIONS);
    expect(res.status).toBe(201);
    const { link, token } = res.json;
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/); // 192 random bits
    expect(link).toMatchObject({ lang: 'pt', showPhoto: false, showTick: true, showPhone: false, opens: 0, active: true });
    expect(new Date(link.expiresAt).getTime() - new Date(link.createdAt).getTime()).toBe(7 * 86_400_000);

    const row = (await t.deps.db.profile.cvLinks.listOf(a.id, 10))[0]!;
    expect(row.tokenHash).toBe(hashCvToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
    // The list never shows the secret again.
    expect(JSON.stringify((await a.call('GET', '/v1/me/cv-links')).json)).not.toContain(token);
  });

  it('opens WITHOUT a login, counts the open, and is kept out of search engines', async () => {
    const a = await worker();
    const { token } = (await a.call('POST', '/v1/me/cv-links', OPTIONS)).json;
    const res = await anon()('GET', `/v1/public/cv/${token}`);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ name: 'Anika Rahman', trade: 'Kitchen helper', phone: null, lang: 'pt' });
    expect(res.headers['x-robots-tag']).toMatch(/noindex/);
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    await anon()('GET', `/v1/public/cv/${token}`);
    expect((await a.call('GET', '/v1/me/cv-links')).json.items[0].opens).toBe(2);
  });

  it('shows a phone number only when the person typed one for this link, and refuses a bad one', async () => {
    const a = await worker();
    const withPhone = (await a.call('POST', '/v1/me/cv-links', { ...OPTIONS, phone: '+351 912 345 678' })).json;
    expect(withPhone.link.showPhone).toBe(true);
    expect((await anon()('GET', `/v1/public/cv/${withPhone.token}`)).json.phone).toBe('+351 912 345 678');
    expect((await a.call('POST', '/v1/me/cv-links', { ...OPTIONS, phone: 'call me' })).status).toBe(400);
    const without = (await a.call('POST', '/v1/me/cv-links', OPTIONS)).json;
    expect((await anon()('GET', `/v1/public/cv/${without.token}`)).json.phone).toBeNull();
  });

  it('shows the photo and the tick only when the person chose them', async () => {
    const a = await worker();
    const plain = (await a.call('POST', '/v1/me/cv-links', { ...OPTIONS, showTick: false })).json;
    const doc = (await anon()('GET', `/v1/public/cv/${plain.token}`)).json;
    expect(doc).toMatchObject({ ticks: [], trustCode: null, photoUrl: null });
  });

  it('stops working when the person taps "Stop sharing", and the person still sees how many opened it', async () => {
    const a = await worker();
    const { link, token } = (await a.call('POST', '/v1/me/cv-links', OPTIONS)).json;
    await anon()('GET', `/v1/public/cv/${token}`);
    expect((await a.call('POST', `/v1/me/cv-links/${link.id}/stop`)).status).toBe(200);
    expect((await anon()('GET', `/v1/public/cv/${token}`)).status).toBe(404);
    const shown = (await a.call('GET', '/v1/me/cv-links')).json.items[0];
    expect(shown).toMatchObject({ active: false, opens: 1 });
  });

  it('stops working when its days are over', async () => {
    const a = await worker();
    const { token } = (await a.call('POST', '/v1/me/cv-links', { ...OPTIONS, days: 1 })).json;
    expect((await anon()('GET', `/v1/public/cv/${token}`)).status).toBe(200);
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    expect((await anon()('GET', `/v1/public/cv/${token}`)).status).toBe(404);
  });

  it('gives the same answer for a wrong, a stopped and an old secret (nothing to learn from the error)', async () => {
    const a = await worker();
    const { link, token } = (await a.call('POST', '/v1/me/cv-links', OPTIONS)).json;
    await a.call('POST', `/v1/me/cv-links/${link.id}/stop`);
    const stopped = await anon()('GET', `/v1/public/cv/${token}`);
    const wrong = await anon()('GET', `/v1/public/cv/${'x'.repeat(32)}`);
    expect(stopped.status).toBe(404);
    expect(wrong.status).toBe(404);
    expect(stopped.json).toEqual(wrong.json);
    expect((await anon()('GET', '/v1/public/cv/short')).status).toBe(400);
    expect((await anon()('GET', `/v1/public/cv/${'../'.repeat(10)}`)).status).toBeGreaterThanOrEqual(400);
  });

  it('can be stopped only by its owner, and only 10 can work at once', async () => {
    const a = await worker();
    const b = await signUp(t);
    const { link, token } = (await a.call('POST', '/v1/me/cv-links', OPTIONS)).json;
    expect((await b.call('POST', `/v1/me/cv-links/${link.id}/stop`)).status).toBe(404);
    expect((await anon()('GET', `/v1/public/cv/${token}`)).status).toBe(200);
    expect((await b.call('GET', '/v1/me/cv-links')).json.items).toEqual([]);

    for (let i = 0; i < 9; i++) expect((await a.call('POST', '/v1/me/cv-links', OPTIONS)).status).toBe(201);
    const over = await a.call('POST', '/v1/me/cv-links', OPTIONS);
    expect(over.status).toBe(409);
    expect(over.json.error.code).toBe('too_many_links');
    await a.call('POST', `/v1/me/cv-links/${link.id}/stop`);
    expect((await a.call('POST', '/v1/me/cv-links', OPTIONS)).status).toBe(201);
  });

  it('checks the days, the language and the switches', async () => {
    const a = await worker();
    const bad = async (body: Record<string, unknown>) => (await a.call('POST', '/v1/me/cv-links', { ...OPTIONS, ...body })).status;
    expect(await bad({ days: 3 })).toBe(400);
    expect(await bad({ days: 365 })).toBe(400);
    expect(await bad({ lang: 'fr' })).toBe(400);
    expect(await bad({ showPhoto: 'yes' })).toBe(400);
  });

  it('does not open for a person who deleted their account', async () => {
    const a = await worker();
    const { token } = (await a.call('POST', '/v1/me/cv-links', OPTIONS)).json;
    expect((await a.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await anon()('GET', `/v1/public/cv/${token}`)).status).toBe(404);
    expect(await t.deps.db.profile.cvLinks.listOf(a.id, 10)).toEqual([]);
    expect(await t.deps.db.profile.work.list(a.id)).toEqual([]);
  });
});

describe('the QR page', () => {
  it('shows only the name and the ticks with their dates, and needs no login', async () => {
    const a = await worker();
    const code = (await a.call('GET', '/v1/me/cv-document?lang=pt&tick=1')).json.trustCode;
    const res = await anon()('GET', `/v1/public/trust/${code}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.json).sort()).toEqual(['name', 'ticks']);
    expect(res.json.name).toBe('Anika Rahman');
    expect(res.json.ticks[0]).toMatchObject({ level: 'phone' });
    expect(JSON.stringify(res.json)).not.toMatch(/Porto|cook|Kitchen|bio/i);
    expect(res.headers['x-robots-tag']).toMatch(/noindex/);
  });

  it('keeps the same code for the same person, and a new code makes the old QR stop working', async () => {
    const a = await worker();
    const first = (await a.call('GET', '/v1/me/cv-document?tick=1')).json.trustCode;
    expect((await a.call('GET', '/v1/me/cv-document?tick=1')).json.trustCode).toBe(first);
    expect((await a.call('POST', '/v1/me/trust-code/reset')).status).toBe(200);
    const second = (await a.call('GET', '/v1/me/cv-document?tick=1')).json.trustCode;
    expect(second).not.toBe(first);
    expect((await anon()('GET', `/v1/public/trust/${first}`)).status).toBe(404);
    expect((await anon()('GET', `/v1/public/trust/${second}`)).status).toBe(200);
  });

  it('gives "not found" for an unknown code', async () => {
    expect((await anon()('GET', `/v1/public/trust/${'z'.repeat(32)}`)).status).toBe(404);
  });
});

describe('the switches', () => {
  it('are all OFF unless the server says otherwise', async () => {
    const a = await signUp(t);
    expect((await a.call('GET', '/v1/features')).json).toEqual({ verification: false, privateDocuments: false, companyChecks: false, references: false });
    expect((await anon()('GET', '/v1/features')).status).toBe(401);
  });

  it('can be switched on with the environment', async () => {
    const t2 = await createTestApp({ FEATURE_VERIFICATION: 'true', FEATURE_REFERENCES: 'true' });
    try {
      const p = await signUp(t2);
      expect((await p.call('GET', '/v1/features')).json).toEqual({ verification: true, privateDocuments: false, companyChecks: false, references: true });
    } finally {
      await t2.close();
    }
  });
});

describe('applying for a job with the profile as the CV', () => {
  async function jobOf(owner: Person) {
    await owner.call('POST', '/v1/companies', { name: 'Harvest Lda', city: 'Alentejo', about: '' });
    return (await owner.call('POST', '/v1/jobs', { title: 'Kitchen helper', city: 'Lisbon', location: 'Marvila', category: 'restaurant', salary: '€1,100 / month', accommodation: 'none', perks: [], language: 'Portuguese' })).json;
  }

  it('works from the profile (no phone number is sent) and an employer can answer in the app', async () => {
    const owner = await signUp(t);
    const job = await jobOf(owner);
    const w = await worker();
    const ok = await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'I can start Monday' });
    expect(ok.status).toBe(201);
    const list = (await owner.call('GET', '/v1/companies/mine/applicants')).json.items;
    expect(list[0].cv).toMatchObject({ fullName: 'Anika Rahman', phone: '', city: 'Porto' });
    expect(list[0].cv.skills).toBe('Kitchen helper, Cooking, Cleaning');
  });

  it('shows the same CV on GET /cv (the Apply button and the chat button read it), only to its owner', async () => {
    const w = await worker();
    const mine = (await w.call('GET', '/v1/cv')).json.cv;
    expect(mine).toMatchObject({ fullName: 'Anika Rahman', phone: '', legalStatus: '', city: 'Porto', skills: 'Kitchen helper, Cooking, Cleaning' });
    expect(typeof mine.updatedAt).toBe('string');
    // somebody else, with an empty profile, gets nothing of it
    const other = await signUp(t);
    expect((await other.call('GET', '/v1/cv')).json).toEqual({ cv: null });
    expect((await anon()('GET', '/v1/cv')).status).toBe(401);
  });

  it('prefers the profile over the old CV box when both exist', async () => {
    const w = await worker();
    await w.call('PUT', '/v1/cv', { fullName: 'Old Way', phone: '+351 912 000 000', legalStatus: '', city: 'Lisbon', skills: 'Cook' });
    expect((await w.call('GET', '/v1/cv')).json.cv).toMatchObject({ fullName: 'Anika Rahman', phone: '' });
  });

  it('still uses an old CV box when the profile has no trade or skills, and asks for one when there is nothing', async () => {
    const owner = await signUp(t);
    const job = await jobOf(owner);
    const w = await signUp(t);
    expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, {})).json.error.code).toBe('cv_required');
    await w.call('PUT', '/v1/cv', { fullName: 'Old Way', phone: '+351 912 000 000', legalStatus: 'NIF ready', city: 'Lisbon', skills: 'Cook' });
    expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(201);
    expect((await owner.call('GET', '/v1/companies/mine/applicants')).json.items[0].cv).toMatchObject({ fullName: 'Old Way', phone: '+351 912 000 000' });
  });
});
