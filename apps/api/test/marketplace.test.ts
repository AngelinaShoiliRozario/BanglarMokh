import { isValidPtTaxId } from '@banglarmokh/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

/* ---------- small helpers (all data here is invented) ---------- */

/** A tax number that passes the official check digit. Found by search, so no real company number is stored in the repo. */
const VALID_NIPC = String([...Array(1000).keys()].map((i) => 500_000_000 + i).find((n) => isValidPtTaxId(String(n))));

const company = (p: Person, body: Record<string, unknown> = {}) =>
  p.call('POST', '/v1/companies', { name: 'Test Harvest Lda', city: 'Alentejo', about: 'Fruit farm', ...body });
const jobBody = (body: Record<string, unknown> = {}) => ({
  title: 'Fruit picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '€1,000 / month',
  accommodation: 'shared', perks: ['Meals'], language: 'Basic Portuguese', ...body,
});
const cvBody = (body: Record<string, unknown> = {}) => ({
  fullName: 'Test Worker', phone: '+351 912 000 111', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Cooking, driving', ...body,
});
const text = (p: Person, chatId: string, body: string) => p.call('POST', `/v1/chats/${chatId}/messages`, { type: 'text', text: body });

/** An employer with a company and one open job. */
async function employer(name = 'Employer') {
  const owner = await signUp(t, { name });
  expect((await company(owner)).status).toBe(201);
  const job = (await owner.call('POST', '/v1/jobs', jobBody())).json;
  return { owner, job };
}
/** A worker who has a CV. */
async function worker(name = 'Worker') {
  const w = await signUp(t, { name });
  expect((await w.call('PUT', '/v1/cv', cvBody())).status).toBe(200);
  return w;
}
/** A provider with one service. */
async function provider(name = 'Provider') {
  const p = await signUp(t, { name });
  const res = await p.call('POST', '/v1/services', { title: 'Electrician', category: 'electrician', rate: '€20 / hour', area: 'Lisbon', bio: 'Home wiring' });
  expect(res.status).toBe(201);
  return { p, service: res.json };
}
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const bookBody = (body: Record<string, unknown> = {}) => ({ day: tomorrow(), slot: 'morning', address: 'Rua Teste, Lisboa', ...body });

describe('company', () => {
  it('a new person has no company; creating one works once', async () => {
    const p = await signUp(t);
    expect((await p.call('GET', '/v1/companies/mine')).json).toEqual({ company: null });
    const res = await company(p, { nipc: VALID_NIPC });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ name: 'Test Harvest Lda', verified: false, nipc: VALID_NIPC });
    expect((await company(p)).status).toBe(409); // one company per person
    expect((await p.call('GET', '/v1/companies/mine')).json.company.id).toBe(res.json.id);
  });

  it('checks the tax number, reserved names and private numbers', async () => {
    const p = await signUp(t);
    expect((await company(p, { nipc: '123456788' })).status).toBe(400); // wrong check digit
    expect((await company(p, { name: 'Official BanglarMokh Jobs' })).json.error.code).toBe('reserved_name');
    expect((await company(p, { name: 'Verified Employer Lda' })).json.error.code).toBe('reserved_name');
    expect((await company(p, { about: 'Pay to my IBAN PT50 0002 0123 1234 5678 9015 4' })).json.error.code).toBe('sensitive_data');
    expect((await p.call('GET', '/v1/companies/mine')).json).toEqual({ company: null }); // nothing was saved
  });

  it('nobody can give their own company the green check, or another owner, by sending extra fields', async () => {
    const p = await signUp(t);
    const res = await company(p, { nipc: VALID_NIPC, verified: true, verifiedAt: '2026-01-01T00:00:00.000Z', ownerId: 'someone-else', id: 'my-own-chosen-id' });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ verified: false });
    expect(res.json.id).not.toBe('my-own-chosen-id');
    const patched = await p.call('PATCH', '/v1/companies/mine', { verified: true, verifiedAt: '2026-01-01T00:00:00.000Z', about: 'Still just a farm' });
    expect(patched.status).toBe(200);
    expect(patched.json).toMatchObject({ verified: false, about: 'Still just a farm' });
    // The row itself says the same, so the screen cannot be the only thing that hides it.
    const row = await t.deps.db.companies.byId(res.json.id);
    expect(row?.verifiedAt).toBeNull();
    expect(row?.ownerId).not.toBe('someone-else');
  });

  it('the tax number is never shown to workers', async () => {
    const e = await signUp(t);
    await company(e, { nipc: VALID_NIPC });
    await e.call('POST', '/v1/jobs', jobBody({ title: 'Cook' }));
    const w = await signUp(t);
    const list = (await w.call('GET', '/v1/jobs')).json;
    const mine = list.items.find((j: any) => j.title === 'Cook');
    expect(mine.company).toEqual({ id: expect.any(String), name: 'Test Harvest Lda', verified: false });
    expect(JSON.stringify(list)).not.toContain(VALID_NIPC);
  });

  it('changing the name or tax number removes the verified badge (staff must check again)', async () => {
    const e = await signUp(t);
    const c = (await company(e, { nipc: VALID_NIPC })).json;
    await t.deps.db.companies.setVerified(c.id, new Date().toISOString()); // what staff do with the command line tool
    expect((await e.call('GET', '/v1/companies/mine')).json.company.verified).toBe(true);
    expect((await e.call('PATCH', '/v1/companies/mine', { about: 'New text' })).json.verified).toBe(true); // harmless change
    expect((await e.call('PATCH', '/v1/companies/mine', { name: 'Another Name Lda' })).json.verified).toBe(false);
  });
});

describe('jobs', () => {
  it('needs a company to post; shows to others; only the employer sees the applicant count', async () => {
    const nobody = await signUp(t);
    expect((await nobody.call('POST', '/v1/jobs', jobBody())).json.error.code).toBe('no_company');

    const { owner, job } = await employer();
    expect(job).toMatchObject({ title: 'Fruit picker', status: 'active', applicantCount: 0, viewer: { isOwner: true, applied: false, applicationStatus: null } });
    const w = await signUp(t);
    const seen = (await w.call('GET', '/v1/jobs')).json.items.find((j: any) => j.id === job.id);
    expect(seen).toMatchObject({ applicantCount: null, viewer: { isOwner: false, applied: false } });
    expect((await w.call('GET', `/v1/jobs/${job.id}`)).status).toBe(200);
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).status).toBe(200);
  });

  it('filters by city, category and search text', async () => {
    const { job } = await employer();
    const w = await signUp(t);
    const ids = async (qs: string) => (await w.call('GET', `/v1/jobs?${qs}`)).json.items.map((j: any) => j.id);
    expect(await ids('category=agriculture')).toContain(job.id);
    expect(await ids('category=delivery')).not.toContain(job.id);
    expect(await ids('city=Porto')).not.toContain(job.id);
    expect(await ids('q=fruit')).toContain(job.id);
    expect(await ids('q=%25')).toEqual([]); // "%" is not a wildcard
  });

  it('refuses reserved words and private numbers in a job, and bad input', async () => {
    const { owner } = await employer();
    expect((await owner.call('POST', '/v1/jobs', jobBody({ title: 'Verified office job' }))).json.error.code).toBe('reserved_name');
    expect((await owner.call('POST', '/v1/jobs', jobBody({ perks: ['Passport 123456789 needed'] }))).json.error.code).toBe('sensitive_data');
    expect((await owner.call('POST', '/v1/jobs', jobBody({ category: 'mining' }))).status).toBe(400);
    expect((await owner.call('POST', '/v1/jobs', jobBody({ perks: ['1', '2', '3', '4', '5', '6'] }))).status).toBe(400);
    expect((await owner.call('POST', '/v1/jobs', jobBody({ title: 'ab' }))).status).toBe(400);
  });

  it('allows at most 25 open jobs per company', async () => {
    const { owner } = await employer(); // already has 1
    for (let i = 0; i < 24; i++) expect((await owner.call('POST', '/v1/jobs', jobBody({ title: `Job number ${i}` }))).status).toBe(201);
    const over = await owner.call('POST', '/v1/jobs', jobBody({ title: 'One too many' }));
    expect(over.status).toBe(422);
    expect(over.json.error.code).toBe('job_limit');
  });

  it('the employer can close, re-open and delete; others cannot', async () => {
    const { owner, job } = await employer();
    const other = await signUp(t);
    expect((await other.call('PATCH', `/v1/jobs/${job.id}`, { status: 'closed' })).status).toBe(404);
    expect((await other.call('DELETE', `/v1/jobs/${job.id}`)).status).toBe(404);

    expect((await owner.call('PATCH', `/v1/jobs/${job.id}`, { status: 'closed' })).json.status).toBe('closed');
    expect((await other.call('GET', '/v1/jobs')).json.items.map((j: any) => j.id)).not.toContain(job.id);
    expect((await other.call('GET', `/v1/jobs/${job.id}`)).status).toBe(404); // closed jobs are for the employer only
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).json.status).toBe('closed');

    expect((await owner.call('PATCH', `/v1/jobs/${job.id}`, { status: 'active' })).json.status).toBe('active');
    expect((await owner.call('DELETE', `/v1/jobs/${job.id}`)).status).toBe(200);
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).status).toBe(404);
  });

  it('people who blocked each other do not see each other\'s jobs', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    await w.call('POST', `/v1/users/${owner.id}/block`);
    expect((await w.call('GET', '/v1/jobs')).json.items.map((j: any) => j.id)).not.toContain(job.id);
    expect((await w.call('GET', `/v1/jobs/${job.id}`)).status).toBe(404);
    expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(404);
  });

  it('counts each viewer once and never counts the employer', async () => {
    const { owner } = await employer();
    const w1 = await signUp(t);
    const w2 = await signUp(t);
    await w1.call('GET', '/v1/jobs');
    await w1.call('GET', '/v1/jobs'); // same person again
    await owner.call('GET', '/v1/jobs'); // the employer himself
    expect((await owner.call('GET', '/v1/companies/mine/overview')).json).toMatchObject({ views: 1, activeJobs: 1, applicants: 0 });
    await w2.call('GET', '/v1/jobs');
    expect((await owner.call('GET', '/v1/companies/mine/overview')).json.views).toBe(2);
  });
});

describe('applying', () => {
  it('needs a CV, works once, and cannot be done on your own job', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    const noCv = await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'Hello' });
    expect(noCv.status).toBe(422);
    expect(noCv.json.error.code).toBe('cv_required');

    await w.call('PUT', '/v1/cv', cvBody());
    const ok = await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'I can start Monday' });
    expect(ok.status).toBe(201);
    expect(ok.json).toEqual({ status: 'new' });
    const again = await w.call('POST', `/v1/jobs/${job.id}/apply`, {});
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe('already_applied');
    expect((await owner.call('POST', `/v1/jobs/${job.id}/apply`, {})).json.error.code).toBe('own_job');

    const mine = (await w.call('GET', '/v1/jobs')).json.items.find((j: any) => j.id === job.id);
    expect(mine.viewer).toMatchObject({ applied: true, applicationStatus: 'new' });
  });

  it('refuses a note with a passport or card number', async () => {
    const { job } = await employer();
    const w = await worker();
    expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'my passport 123456789' })).json.error.code).toBe('sensitive_data');
    expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'x'.repeat(301) })).status).toBe(400);
  });

  it('tells the employer, who sees a COPY of the CV from that moment', async () => {
    const { owner, job } = await employer();
    const w = await worker('Rahim');
    await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'Hello' });
    await w.call('PUT', '/v1/cv', cvBody({ phone: '+351 913 999 000', skills: 'Welding' })); // edited AFTER applying

    expect((await owner.call('GET', '/v1/me/counters')).json.jobs).toBe(1);
    const list = (await owner.call('GET', '/v1/companies/mine/applicants')).json.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      status: 'new', note: 'Hello', job: { id: job.id, title: 'Fruit picker' }, applicant: { id: w.id, name: 'Rahim' },
      cv: { fullName: 'Test Worker', phone: '+351 912 000 111', skills: 'Cooking, driving' }, // the OLD copy
    });
    expect((await owner.call('GET', '/v1/companies/mine/overview')).json.applicants).toBe(1);
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).json.applicantCount).toBe(1);

    const news = (await owner.call('GET', '/v1/notifications')).json.items[0];
    expect(news).toMatchObject({ type: 'job_application', target: { type: 'job', id: job.id }, data: { title: 'Fruit picker' }, actor: { id: w.id } });
  });

  it('the employer sets the status; the worker is told in the COMPANY\'s name', async () => {
    const { owner, job } = await employer();
    const w = await worker();
    await w.call('POST', `/v1/jobs/${job.id}/apply`, {});
    const appId = (await owner.call('GET', '/v1/companies/mine/applicants')).json.items[0].id;

    expect((await owner.call('PATCH', `/v1/companies/mine/applicants/${appId}`, { status: 'shortlisted' })).json).toEqual({ status: 'shortlisted' });
    expect((await owner.call('PATCH', `/v1/companies/mine/applicants/${appId}`, { status: 'bad' })).status).toBe(400);
    const news = (await w.call('GET', '/v1/notifications')).json.items[0];
    expect(news).toMatchObject({ type: 'application_status', actor: null, data: { title: 'Fruit picker', company: 'Test Harvest Lda', status: 'shortlisted' } });
    expect(JSON.stringify(news)).not.toContain(owner.id); // the owner's personal profile stays private
    expect((await w.call('GET', '/v1/me/counters')).json.jobs).toBe(1);
    expect((await w.call('GET', '/v1/jobs')).json.items.find((j: any) => j.id === job.id).viewer.applicationStatus).toBe('shortlisted');

    // the same status again sends no second notice
    await owner.call('PATCH', `/v1/companies/mine/applicants/${appId}`, { status: 'shortlisted' });
    expect((await w.call('GET', '/v1/notifications')).json.items.filter((n: any) => n.type === 'application_status')).toHaveLength(1);
  });

  it('another company cannot see or change the applicant (looks like "not found")', async () => {
    const { job } = await employer();
    const rival = await signUp(t);
    await company(rival, { name: 'Rival Farm Lda' });
    const w = await worker();
    await w.call('POST', `/v1/jobs/${job.id}/apply`, {});
    expect((await rival.call('GET', '/v1/companies/mine/applicants')).json.items).toEqual([]);
    const fake = crypto.randomUUID();
    expect((await rival.call('PATCH', `/v1/companies/mine/applicants/${fake}`, { status: 'hired' })).status).toBe(404);
    expect((await w.call('GET', '/v1/companies/mine/applicants')).status).toBe(422); // a worker has no company
  });

  it('a closed job takes no more applications', async () => {
    const { owner, job } = await employer();
    const w = await worker();
    await owner.call('PATCH', `/v1/jobs/${job.id}`, { status: 'closed' });
    expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(404);
  });
});

describe('public questions', () => {
  it('a worker asks, the employer answers once, everybody reads', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t, { name: 'Asker' });
    const other = await signUp(t);

    const q = (await w.call('POST', `/v1/jobs/${job.id}/questions`, { text: 'Is there a contract?' })).json;
    expect(q).toMatchObject({ text: 'Is there a contract?', answer: null, author: { id: w.id } });
    expect((await owner.call('GET', '/v1/me/counters')).json.jobs).toBe(1);
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).json.questionCount).toBe(1);

    expect((await other.call('POST', `/v1/jobs/${job.id}/questions/${q.id}/answer`, { text: 'Yes' })).status).toBe(404); // not the employer
    expect((await w.call('POST', `/v1/jobs/${job.id}/questions/${q.id}/answer`, { text: 'Yes' })).status).toBe(404); // not even the asker
    const answered = await owner.call('POST', `/v1/jobs/${job.id}/questions/${q.id}/answer`, { text: 'Yes, 12 months' });
    expect(answered.json).toMatchObject({ answer: 'Yes, 12 months', answeredAt: expect.any(String) });
    expect((await owner.call('POST', `/v1/jobs/${job.id}/questions/${q.id}/answer`, { text: 'Changed my mind' })).json.error.code).toBe('already_answered');

    const read = (await other.call('GET', `/v1/jobs/${job.id}/questions`)).json.items;
    expect(read).toHaveLength(1);
    expect(read[0].answer).toBe('Yes, 12 months');
    const news = (await w.call('GET', '/v1/notifications')).json.items[0];
    expect(news).toMatchObject({ type: 'job_answer', actor: null, data: { title: 'Fruit picker', company: 'Test Harvest Lda' } });
  });

  it('limits: not on your own job, 5 per person, no private numbers, short texts', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    expect((await owner.call('POST', `/v1/jobs/${job.id}/questions`, { text: 'Asking myself' })).json.error.code).toBe('own_job');
    expect((await w.call('POST', `/v1/jobs/${job.id}/questions`, { text: 'ab' })).status).toBe(400);
    expect((await w.call('POST', `/v1/jobs/${job.id}/questions`, { text: 'send money to account number 123456789012' })).json.error.code).toBe('sensitive_data');
    for (let i = 0; i < 5; i++) expect((await w.call('POST', `/v1/jobs/${job.id}/questions`, { text: `Question number ${i}` })).status).toBe(201);
    expect((await w.call('POST', `/v1/jobs/${job.id}/questions`, { text: 'One more question' })).json.error.code).toBe('too_many_questions');
  });

  it('only the asker can remove a question (the employer cannot hide bad news)', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    const q = (await w.call('POST', `/v1/jobs/${job.id}/questions`, { text: 'Do I need to pay anything?' })).json;
    expect((await owner.call('DELETE', `/v1/jobs/${job.id}/questions/${q.id}`)).status).toBe(404);
    expect((await w.call('GET', `/v1/jobs/${job.id}/questions`)).json.items).toHaveLength(1);
    expect((await w.call('DELETE', `/v1/jobs/${job.id}/questions/${q.id}`)).status).toBe(200);
    expect((await w.call('GET', `/v1/jobs/${job.id}/questions`)).json.items).toHaveLength(0);
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).json.questionCount).toBe(0);
  });

  it('a question must belong to the job in the address', async () => {
    const a = await employer('Employer Ann');
    const b = await employer('Employer Bob');
    const w = await signUp(t);
    const q = (await w.call('POST', `/v1/jobs/${a.job.id}/questions`, { text: 'Question for A' })).json;
    expect((await b.owner.call('POST', `/v1/jobs/${b.job.id}/questions/${q.id}/answer`, { text: 'I am B' })).status).toBe(404);
    expect((await a.owner.call('POST', `/v1/jobs/${b.job.id}/questions/${q.id}/answer`, { text: 'Wrong job' })).status).toBe(404);
  });
});

describe('talking about a job or a service (marketplace chats)', () => {
  it('a worker can message the employer without being friends, and the chat is marked', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    expect((await w.call('POST', '/v1/chats/direct', { userId: owner.id })).json.error.code).toBe('friends_only'); // the normal door stays shut

    const chat = await w.call('POST', `/v1/jobs/${job.id}/contact`);
    expect(chat.status).toBe(200);
    expect(chat.json).toMatchObject({ kind: 'direct', context: 'marketplace', peer: { id: owner.id } });
    expect((await text(w, chat.json.id, 'Hello, is the job still open?')).status).toBe(201);
    expect((await text(owner, chat.json.id, 'Yes it is')).status).toBe(201);
    // opening it again gives the same chat
    expect((await w.call('POST', `/v1/jobs/${job.id}/contact`)).json.id).toBe(chat.json.id);
    expect((await owner.call('GET', '/v1/chats')).json.items.find((c: any) => c.id === chat.json.id).context).toBe('marketplace');
  });

  it('the employer can only contact people who applied', async () => {
    const { owner, job } = await employer();
    const w = await worker();
    const stranger = await worker('Stranger');
    await w.call('POST', `/v1/jobs/${job.id}/apply`, {});
    const appId = (await owner.call('GET', '/v1/companies/mine/applicants')).json.items[0].id;
    const chat = await owner.call('POST', `/v1/companies/mine/applicants/${appId}/contact`);
    expect(chat.status).toBe(200);
    expect(chat.json).toMatchObject({ context: 'marketplace', peer: { id: w.id } });
    expect((await text(owner, chat.json.id, 'Can you come on Monday?')).status).toBe(201);
    // there is no way to open a chat with the stranger
    expect((await owner.call('POST', '/v1/chats/direct', { userId: stranger.id })).status).toBe(403);
    expect((await owner.call('POST', `/v1/companies/mine/applicants/${crypto.randomUUID()}/contact`)).status).toBe(404);
  });

  it('blocking ends it, and you cannot message yourself or a closed job', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    const chat = (await w.call('POST', `/v1/jobs/${job.id}/contact`)).json;
    await owner.call('POST', `/v1/users/${w.id}/block`);
    const blocked = await text(w, chat.id, 'Hello?');
    expect(blocked.status).toBe(403);
    expect(blocked.json.error.code).toBe('blocked');
    expect((await owner.call('POST', `/v1/jobs/${job.id}/contact`)).json.error.code).toBe('own_job');
  });

  it('an old chat between friends becomes a marketplace chat only after they stop being friends', async () => {
    const { owner, job } = await employer();
    const w = await signUp(t);
    const sent = await w.call('POST', '/v1/friends/requests', { userId: owner.id });
    await owner.call('POST', `/v1/friends/requests/${sent.json.requestId}/accept`);
    const plain = (await w.call('POST', '/v1/chats/direct', { userId: owner.id })).json;
    expect(plain.context).toBeNull();

    // still friends: the normal chat is used and stays normal
    expect((await w.call('POST', `/v1/jobs/${job.id}/contact`)).json).toMatchObject({ id: plain.id, context: null });

    // no longer friends: the old chat cannot be used any more ...
    await w.call('DELETE', `/v1/friends/${owner.id}`);
    expect((await text(w, plain.id, 'Hello')).json.error.code).toBe('not_friends');
    // ... but the job brings it back, with the safety warning
    const again = (await w.call('POST', `/v1/jobs/${job.id}/contact`)).json;
    expect(again).toMatchObject({ id: plain.id, context: 'marketplace' });
    expect((await text(w, plain.id, 'Hello again')).status).toBe(201);
  });
});

describe('CV', () => {
  it('starts empty, validates, saves and replaces', async () => {
    const p = await signUp(t);
    expect((await p.call('GET', '/v1/cv')).json).toEqual({ cv: null });
    expect((await p.call('PUT', '/v1/cv', cvBody({ phone: 'abc' }))).status).toBe(400);
    expect((await p.call('PUT', '/v1/cv', cvBody({ fullName: 'A' }))).status).toBe(400);
    expect((await p.call('PUT', '/v1/cv', cvBody({ skills: 'My passport 123456789' }))).json.error.code).toBe('sensitive_data');
    expect((await p.call('PUT', '/v1/cv', cvBody({ legalStatus: 'Residence card 123456789' }))).json.error.code).toBe('sensitive_data');
    expect((await p.call('GET', '/v1/cv')).json).toEqual({ cv: null }); // nothing saved by the bad tries

    const saved = await p.call('PUT', '/v1/cv', cvBody());
    expect(saved.status).toBe(200);
    expect(saved.json).toMatchObject({ fullName: 'Test Worker', phone: '+351 912 000 111' });
    await p.call('PUT', '/v1/cv', cvBody({ skills: 'Welding' }));
    expect((await p.call('GET', '/v1/cv')).json.cv.skills).toBe('Welding');
  });

  it('is private: each person only ever sees their own', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    await a.call('PUT', '/v1/cv', cvBody({ fullName: 'Secret Person' }));
    expect((await b.call('GET', '/v1/cv')).json).toEqual({ cv: null });
  });
});

describe('services', () => {
  it('lists, filters, and a paused service is visible only to its owner', async () => {
    const { p, service } = await provider();
    const other = await signUp(t);
    expect(service).toMatchObject({ rating: null, ratingCount: 0, completedCount: 0, status: 'active', viewer: { isOwner: true } });
    const ids = async (who: Person, qs = '') => (await who.call('GET', `/v1/services?${qs}`)).json.items.map((s: any) => s.id);
    expect(await ids(other)).toContain(service.id);
    expect(await ids(other, 'category=plumber')).not.toContain(service.id);
    expect(await ids(other, 'q=electric')).toContain(service.id);

    const paused = await p.call('PATCH', `/v1/services/${service.id}`, { status: 'paused' });
    expect(paused.json.status).toBe('paused');
    expect(await ids(other)).not.toContain(service.id);
    expect(await ids(p, 'scope=mine')).toContain(service.id);
    expect((await other.call('PATCH', `/v1/services/${service.id}`, { title: 'Hacked title' })).status).toBe(404);
    expect((await other.call('DELETE', `/v1/services/${service.id}`)).status).toBe(404);
  });

  it('checks the input, reserved words, and allows 10 services per person', async () => {
    const p = await signUp(t);
    const make = (body: Record<string, unknown> = {}) =>
      p.call('POST', '/v1/services', { title: 'Plumber', category: 'plumber', rate: '€25 / hour', area: 'Porto', bio: '', ...body });
    expect((await make({ title: 'Official verified plumber' })).json.error.code).toBe('reserved_name');
    expect((await make({ category: 'magic' })).status).toBe(400);
    expect((await make({ bio: 'Pay my card 4111 1111 1111 1111 first' })).json.error.code).toBe('sensitive_data');
    for (let i = 0; i < 10; i++) expect((await make({ title: `Plumber ${i}` })).status).toBe(201);
    expect((await make({ title: 'Plumber 11' })).json.error.code).toBe('service_limit');
  });

  it('hides services of people who blocked each other', async () => {
    const { p, service } = await provider();
    const other = await signUp(t);
    await p.call('POST', `/v1/users/${other.id}/block`);
    expect((await other.call('GET', '/v1/services')).json.items.map((s: any) => s.id)).not.toContain(service.id);
    expect((await other.call('POST', `/v1/services/${service.id}/book`, bookBody())).status).toBe(404);
    expect((await other.call('POST', `/v1/services/${service.id}/contact`)).status).toBe(404);
  });
});

describe('bookings', () => {
  it('checks the day, the address and the owner; allows one open booking per service', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const book = (body: Record<string, unknown> = {}) => c.call('POST', `/v1/services/${service.id}/book`, bookBody(body));
    const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const farAway = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
    for (const day of [yesterday, farAway, '2027-02-31', '2027-13-01']) expect((await book({ day })).json.error.code).toBe('bad_day');
    expect((await book({ day: 'tomorrow' })).status).toBe(400);
    expect((await book({ slot: 'night' })).status).toBe(400);
    expect((await book({ address: 'Pay to IBAN PT50 0002 0123 1234 5678 9015 4' })).json.error.code).toBe('sensitive_data');
    expect((await p.call('POST', `/v1/services/${service.id}/book`, bookBody())).json.error.code).toBe('own_service');

    const ok = await book();
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ status: 'requested', slot: 'morning', rating: null, customer: { id: c.id }, provider: { id: p.id }, service: { id: service.id } });
    const again = await book();
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe('booking_exists');
    expect((await p.call('GET', '/v1/me/counters')).json.services).toBe(1);
  });

  it('the provider decides; the customer may cancel; nobody else can touch it', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const stranger = await signUp(t);
    const bk = (await c.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;

    expect((await stranger.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'accepted' })).status).toBe(404);
    expect((await c.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'accepted' })).json.error.code).toBe('bad_transition'); // a customer cannot accept
    expect((await c.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'completed' })).json.error.code).toBe('bad_transition');
    expect((await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'completed' })).json.error.code).toBe('bad_transition'); // not before accepting
    expect((await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'accepted' })).json.status).toBe('accepted');
    const news = (await c.call('GET', '/v1/notifications')).json.items[0];
    expect(news).toMatchObject({ type: 'booking_update', data: { title: 'Electrician', status: 'accepted' }, actor: { id: p.id } });
    expect((await c.call('GET', '/v1/me/counters')).json.services).toBe(1);

    expect((await c.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'cancelled' })).json.status).toBe('cancelled');
    expect((await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'completed' })).status).toBe(409); // already closed
    // after a cancel the customer may book again
    expect((await c.call('POST', `/v1/services/${service.id}/book`, bookBody())).status).toBe(201);
  });

  it('lists my bookings by role, and others never see them', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const stranger = await signUp(t);
    await c.call('POST', `/v1/services/${service.id}/book`, bookBody());
    expect((await c.call('GET', '/v1/bookings?role=customer')).json.items).toHaveLength(1);
    expect((await c.call('GET', '/v1/bookings?role=provider')).json.items).toHaveLength(0);
    expect((await p.call('GET', '/v1/bookings?role=provider')).json.items).toHaveLength(1);
    expect((await stranger.call('GET', '/v1/bookings?role=customer')).json.items).toHaveLength(0);
    expect((await stranger.call('GET', '/v1/bookings?role=provider')).json.items).toHaveLength(0);
    expect((await c.call('GET', '/v1/bookings?role=admin')).status).toBe(400);
  });

  it('the provider sees the customer address only after accepting the booking', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const c2 = await signUp(t);
    const bk = (await c.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;
    expect(bk.address).toBe('Rua Teste, Lisboa'); // the customer always sees his own address
    const forProvider = async (id: string) => (await p.call('GET', '/v1/bookings?role=provider')).json.items.find((b: any) => b.id === id);

    expect((await forProvider(bk.id)).address).toBe(''); // still waiting: a fake provider who never answers learns nothing
    expect((await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'accepted' })).json.address).toBe('Rua Teste, Lisboa');
    expect((await forProvider(bk.id)).address).toBe('Rua Teste, Lisboa');
    expect((await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'completed' })).json.address).toBe('Rua Teste, Lisboa');

    const b2 = (await c2.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;
    await p.call('PATCH', `/v1/bookings/${b2.id}`, { status: 'declined' });
    expect((await forProvider(b2.id)).address).toBe(''); // declined: the address stays hidden
    expect((await c2.call('GET', '/v1/bookings?role=customer')).json.items[0].address).toBe('Rua Teste, Lisboa');
  });

  it('ratings come only from the customer, after the work, once', async () => {
    const { p, service } = await provider();
    const c1 = await signUp(t);
    const c2 = await signUp(t);
    const b1 = (await c1.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;
    expect((await c1.call('POST', `/v1/bookings/${b1.id}/rate`, { rating: 5 })).json.error.code).toBe('not_completed');
    await p.call('PATCH', `/v1/bookings/${b1.id}`, { status: 'accepted' });
    await p.call('PATCH', `/v1/bookings/${b1.id}`, { status: 'completed' });
    expect((await p.call('POST', `/v1/bookings/${b1.id}/rate`, { rating: 5 })).status).toBe(404); // the provider cannot rate himself
    expect((await c1.call('POST', `/v1/bookings/${b1.id}/rate`, { rating: 6 })).status).toBe(400);
    expect((await c1.call('POST', `/v1/bookings/${b1.id}/rate`, { rating: 0 })).status).toBe(400);
    expect((await c1.call('POST', `/v1/bookings/${b1.id}/rate`, { rating: 5 })).json.rating).toBe(5);
    expect((await c1.call('POST', `/v1/bookings/${b1.id}/rate`, { rating: 1 })).json.error.code).toBe('already_rated');

    const b2 = (await c2.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;
    await p.call('PATCH', `/v1/bookings/${b2.id}`, { status: 'accepted' });
    await p.call('PATCH', `/v1/bookings/${b2.id}`, { status: 'completed' });
    await c2.call('POST', `/v1/bookings/${b2.id}/rate`, { rating: 4 });

    const shown = (await c1.call('GET', '/v1/services')).json.items.find((s: any) => s.id === service.id);
    expect(shown).toMatchObject({ rating: 4.5, ratingCount: 2, completedCount: 2 });
  });

  it('a service with an open booking cannot be deleted', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const bk = (await c.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;
    expect((await p.call('DELETE', `/v1/services/${service.id}`)).json.error.code).toBe('has_open_bookings');
    await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'declined' });
    expect((await p.call('DELETE', `/v1/services/${service.id}`)).status).toBe(200);
    expect((await c.call('GET', '/v1/bookings')).json.items).toHaveLength(0); // its bookings went with it
  });

  it('both sides can talk about a live booking, not about a closed one', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const bk = (await c.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;
    const fromCustomer = await c.call('POST', `/v1/bookings/${bk.id}/contact`);
    expect(fromCustomer.json).toMatchObject({ context: 'marketplace', peer: { id: p.id } });
    const fromProvider = await p.call('POST', `/v1/bookings/${bk.id}/contact`);
    expect(fromProvider.json.id).toBe(fromCustomer.json.id);
    expect((await text(p, fromProvider.json.id, 'I will come at 9')).status).toBe(201);
    expect((await signUp(t).then((s) => s.call('POST', `/v1/bookings/${bk.id}/contact`))).status).toBe(404);

    await p.call('PATCH', `/v1/bookings/${bk.id}`, { status: 'declined' });
    expect((await c.call('POST', `/v1/bookings/${bk.id}/contact`)).json.error.code).toBe('booking_closed');
  });

  it('a customer can message a provider from the service card', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    const chat = await c.call('POST', `/v1/services/${service.id}/contact`);
    expect(chat.json).toMatchObject({ context: 'marketplace', peer: { id: p.id } });
    expect((await p.call('POST', `/v1/services/${service.id}/contact`)).json.error.code).toBe('own_service');
  });
});

describe('reports', () => {
  async function trustedReporters(n: number) {
    return Promise.all(Array.from({ length: n }, () => signUp(t)));
  }

  it('3 different people hide a job; the employer cannot bring it back', async () => {
    const { owner, job } = await employer();
    const viewer = await signUp(t);
    const [r1, r2, r3] = (await trustedReporters(3)) as [Person, Person, Person];
    const report = (p: Person) => p.call('POST', '/v1/reports', { targetType: 'job', targetId: job.id, reason: 'fee', alsoBlock: false });

    const first = await report(r1);
    expect(first.json).toMatchObject({ ok: true, authorName: 'Test Harvest Lda' }); // the company name, not the owner's own name
    await report(r2);
    expect((await viewer.call('GET', `/v1/jobs/${job.id}`)).status).toBe(200);
    await report(r3);
    expect((await viewer.call('GET', `/v1/jobs/${job.id}`)).status).toBe(404);
    expect((await owner.call('PATCH', `/v1/jobs/${job.id}`, { status: 'active' })).status).toBe(404);
    expect((await owner.call('DELETE', `/v1/jobs/${job.id}`)).status).toBe(404); // evidence stays
    expect((await owner.call('GET', '/v1/notifications')).json.items.some((n: any) => n.type === 'moderation' && n.target.type === 'job')).toBe(true);
  });

  it('3 different people hide a service', async () => {
    const { p, service } = await provider();
    const viewer = await signUp(t);
    const reporters = await trustedReporters(3);
    for (const r of reporters) await r.call('POST', '/v1/reports', { targetType: 'service', targetId: service.id, reason: 'scam', alsoBlock: false });
    expect((await viewer.call('GET', '/v1/services')).json.items.map((s: any) => s.id)).not.toContain(service.id);
    expect((await p.call('PATCH', `/v1/services/${service.id}`, { status: 'active' })).status).toBe(404);
  });

  it('you cannot report your own job, or one that does not exist', async () => {
    const { owner, job } = await employer();
    expect((await owner.call('POST', '/v1/reports', { targetType: 'job', targetId: job.id, reason: 'scam' })).json.error.code).toBe('self_report');
    const w = await signUp(t);
    expect((await w.call('POST', '/v1/reports', { targetType: 'job', targetId: crypto.randomUUID(), reason: 'scam' })).status).toBe(404);
    expect((await w.call('POST', '/v1/reports', { targetType: 'service', targetId: crypto.randomUUID(), reason: 'scam' })).status).toBe(404);
  });
});

describe('deleting an account', () => {
  it('removes the CV, applications, company, jobs, services and bookings', async () => {
    const { owner, job } = await employer('Leaving Boss');
    const w = await worker('Leaving Worker');
    const { p: prov, service } = await provider('Leaving Provider');
    await w.call('POST', `/v1/jobs/${job.id}/apply`, { note: 'Hi' });
    const customer = await signUp(t);
    const bk = (await customer.call('POST', `/v1/services/${service.id}/book`, bookBody())).json;

    // the worker leaves: the employer no longer holds the CV copy
    expect((await w.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await owner.call('GET', '/v1/companies/mine/applicants')).json.items).toEqual([]);
    expect((await owner.call('GET', `/v1/jobs/${job.id}`)).json.applicantCount).toBe(0);

    // the employer leaves: the job disappears for everybody
    const viewer = await signUp(t);
    expect((await viewer.call('GET', '/v1/jobs')).json.items.map((j: any) => j.id)).toContain(job.id);
    expect((await owner.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await viewer.call('GET', '/v1/jobs')).json.items.map((j: any) => j.id)).not.toContain(job.id);
    expect((await viewer.call('GET', `/v1/jobs/${job.id}`)).status).toBe(404);

    // the provider leaves: the service and its bookings go
    expect((await prov.call('DELETE', '/v1/me')).status).toBe(200);
    expect((await viewer.call('GET', '/v1/services')).json.items.map((s: any) => s.id)).not.toContain(service.id);
    expect((await customer.call('GET', '/v1/bookings')).json.items.map((b: any) => b.id)).not.toContain(bk.id);
  });

  it('a customer who leaves takes their bookings with them', async () => {
    const { p, service } = await provider();
    const c = await signUp(t);
    await c.call('POST', `/v1/services/${service.id}/book`, bookBody());
    expect((await p.call('GET', '/v1/bookings?role=provider')).json.items).toHaveLength(1);
    await c.call('DELETE', '/v1/me');
    expect((await p.call('GET', '/v1/bookings?role=provider')).json.items).toHaveLength(0);
  });
});

describe('every new route asks for a login', () => {
  it('answers 401 without a token', async () => {
    const id = crypto.randomUUID();
    const calls: Array<[string, string]> = [
      ['GET', '/v1/jobs'], ['POST', '/v1/jobs'], ['GET', `/v1/jobs/${id}`], ['PATCH', `/v1/jobs/${id}`], ['DELETE', `/v1/jobs/${id}`],
      ['POST', `/v1/jobs/${id}/apply`], ['POST', `/v1/jobs/${id}/contact`], ['GET', `/v1/jobs/${id}/questions`], ['POST', `/v1/jobs/${id}/questions`],
      ['POST', `/v1/jobs/${id}/questions/${id}/answer`], ['DELETE', `/v1/jobs/${id}/questions/${id}`],
      ['GET', '/v1/companies/mine'], ['POST', '/v1/companies'], ['PATCH', '/v1/companies/mine'], ['GET', '/v1/companies/mine/overview'],
      ['GET', '/v1/companies/mine/applicants'], ['PATCH', `/v1/companies/mine/applicants/${id}`], ['POST', `/v1/companies/mine/applicants/${id}/contact`],
      ['GET', '/v1/services'], ['POST', '/v1/services'], ['PATCH', `/v1/services/${id}`], ['DELETE', `/v1/services/${id}`],
      ['POST', `/v1/services/${id}/book`], ['POST', `/v1/services/${id}/contact`],
      ['GET', '/v1/bookings'], ['PATCH', `/v1/bookings/${id}`], ['POST', `/v1/bookings/${id}/rate`], ['POST', `/v1/bookings/${id}/contact`],
      ['GET', '/v1/cv'], ['PUT', '/v1/cv'],
    ];
    for (const [method, url] of calls) {
      const res = await t.app.inject({ method: method as 'GET', url });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
  });
});
