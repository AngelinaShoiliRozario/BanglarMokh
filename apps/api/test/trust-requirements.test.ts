import { isValidPtNiss, isValidPtTaxId } from '@banglarmokh/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { portugueseMeets } from '../src/modules/trust/requirements.js';
import { caller, createTestApp, makePaperPhoto, privateUpload, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true' });
});
afterAll(async () => {
  await t.close();
});

const VALID_NIF = String([...Array(1000).keys()].map((i) => 200_000_000 + i * 13).find((n) => isValidPtTaxId(String(n))));
const VALID_NISS = String([...Array(2000).keys()].map((i) => 12_345_678_000 + i).find((n) => isValidPtNiss(String(n))));
const FUTURE = '2031-06-30';

async function photo(p: Person): Promise<string> {
  const r = await privateUpload(t, p, 'vault', await makePaperPhoto());
  expect(r.status).toBe(201);
  return r.json.id as string;
}
const addDoc = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/me/documents', body);

async function employer(name = 'Req Farm', verified = true) {
  const owner = await signUp(t, { name: `Owner ${name}` });
  const company = (await owner.call('POST', '/v1/companies', { name: `${name} Lda`, city: 'Alentejo', about: '' })).json as { id: string };
  if (verified) await t.deps.db.companies.setVerified(company.id, new Date().toISOString());
  const job = (await owner.call('POST', '/v1/jobs', { title: 'Fruit picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
  expect(job.id).toBeTruthy();
  return { owner, company, job };
}
const setReq = (owner: Person, jobId: string, body: Record<string, unknown>) => owner.call('PUT', `/v1/jobs/${jobId}/requirements`, body);
const getReq = (p: Person, jobId: string) => p.call('GET', `/v1/jobs/${jobId}/requirements`);

describe('"Portuguese basic" and "Portuguese good"', () => {
  it('basic needs A2 or better, good needs B1 or better; a few spellings of the name count', () => {
    const lang = (name: string, level: string) => [{ name, level }] as Parameters<typeof portugueseMeets>[0];
    expect(portugueseMeets(lang('Portuguese', 'a2'), 'basic')).toBe(true);
    expect(portugueseMeets(lang('Portuguese', 'a1'), 'basic')).toBe(false);
    expect(portugueseMeets(lang('Portuguese', 'a2'), 'good')).toBe(false);
    expect(portugueseMeets(lang('Portuguese', 'b1'), 'good')).toBe(true);
    expect(portugueseMeets(lang('Português', 'c1'), 'good')).toBe(true);
    expect(portugueseMeets(lang('  PORTUGUESE ', 'native'), 'good')).toBe(true);
    expect(portugueseMeets(lang('পর্তুগিজ', 'b2'), 'good')).toBe(true);
    expect(portugueseMeets(lang('Spanish', 'native'), 'basic')).toBe(false);
    expect(portugueseMeets([], 'basic')).toBe(false);
  });
});

describe('the papers a job needs', () => {
  it('the employer writes the list; a worker sees "You have 2 of 3" and the employer sees no count', async () => {
    const { owner, job } = await employer('List Farm');
    expect((await getReq(owner, job.id)).json).toEqual({ requirements: { docs: [], portuguese: null }, mine: null });
    const saved = await setReq(owner, job.id, { docs: ['residence_permit', 'nif', 'nif', 'driving_licence'], portuguese: null });
    expect(saved.status).toBe(200);
    expect(saved.json.requirements.docs).toEqual(['residence_permit', 'nif', 'driving_licence']); // the same paper twice counts once
    expect(saved.json.mine).toBeNull();

    const worker = await signUp(t, { name: 'Counting Worker' });
    expect((await getReq(worker, job.id)).json.mine).toEqual({ met: 0, total: 3, items: [{ key: 'residence_permit', met: false }, { key: 'nif', met: false }, { key: 'driving_licence', met: false }] });
    await addDoc(worker, { kind: 'nif', number: VALID_NIF });
    await addDoc(worker, { kind: 'residence_permit', fileId: await photo(worker), validUntil: FUTURE });
    expect((await getReq(worker, job.id)).json.mine).toMatchObject({ met: 2, total: 3 });
  });

  it('does not count a paper that ran out or was refused', async () => {
    const { owner, job } = await employer('Expired Farm');
    await setReq(owner, job.id, { docs: ['residence_permit', 'niss'], portuguese: null });
    const worker = await signUp(t);
    const permit = await addDoc(worker, { kind: 'residence_permit', fileId: await photo(worker), validUntil: FUTURE });
    await addDoc(worker, { kind: 'niss', number: VALID_NISS });
    expect((await getReq(worker, job.id)).json.mine).toMatchObject({ met: 2, total: 2 });
    await t.deps.db.papers.documents.update(permit.json.id, worker.id, { status: 'expired' }, new Date().toISOString());
    expect((await getReq(worker, job.id)).json.mine).toMatchObject({ met: 1, total: 2 });
  });

  it('can ask for a level of Portuguese; the worker\'s own language list answers it', async () => {
    const { owner, job } = await employer('Language Farm');
    await setReq(owner, job.id, { docs: ['nif'], portuguese: 'good' });
    const worker = await signUp(t);
    await addDoc(worker, { kind: 'nif', number: VALID_NIF });
    expect((await getReq(worker, job.id)).json.mine).toMatchObject({ met: 1, total: 2, items: [{ key: 'nif', met: true }, { key: 'portuguese', met: false }] });
    expect((await worker.call('PATCH', '/v1/me', { languages: [{ name: 'Portuguese', level: 'b1' }] })).status).toBe(200);
    expect((await getReq(worker, job.id)).json.mine).toMatchObject({ met: 2, total: 2 });
  });

  it('shows no count when the job needs nothing', async () => {
    const { job } = await employer('Nothing Farm');
    const worker = await signUp(t);
    expect((await getReq(worker, job.id)).json).toEqual({ requirements: { docs: [], portuguese: null }, mine: null });
  });

  it('can be changed only by the company that owns the job', async () => {
    const { owner, job } = await employer('Owner Only Farm');
    const other = await employer('Rival Farm');
    const worker = await signUp(t);
    expect((await setReq(other.owner, job.id, { docs: ['nif'], portuguese: null })).status).toBe(404);
    expect((await setReq(worker, job.id, { docs: ['nif'], portuguese: null })).status).toBe(404);
    expect((await setReq(owner, '00000000-0000-4000-8000-000000000000', { docs: [], portuguese: null })).status).toBe(404);
    for (const bad of [{ docs: ['passport', 'nif', 'niss', 'driving_licence', 'training', 'residence_permit'], portuguese: null }, { docs: ['criminal_record'], portuguese: null }, { docs: [], portuguese: 'fluent' }, { docs: 'nif' }]) {
      expect((await setReq(owner, job.id, bad)).status).toBe(400);
    }
    expect((await getReq(worker, job.id)).json.requirements.docs).toEqual([]); // nothing was changed by the refused tries
  });

  it('hides a closed, hidden or blocked job from everybody but its owner', async () => {
    const { owner, job } = await employer('Closed Farm');
    await setReq(owner, job.id, { docs: ['nif'], portuguese: null });
    const worker = await signUp(t);
    const blocked = await signUp(t);
    expect((await owner.call('POST', `/v1/users/${blocked.id}/block`)).status).toBe(200);
    expect((await getReq(blocked, job.id)).status).toBe(404);
    expect((await getReq(worker, job.id)).status).toBe(200);
    await t.deps.db.jobs.setStatus(job.id, 'closed', new Date().toISOString());
    expect((await getReq(worker, job.id)).status).toBe(404);
    expect((await getReq(owner, job.id)).status).toBe(200); // the owner still sees it
    await t.deps.db.jobs.setStatus(job.id, 'hidden', new Date().toISOString());
    expect((await getReq(owner, job.id)).status).toBe(404);
  });

  it('asks for a login', async () => {
    const { job } = await employer('Login Req Farm');
    expect((await caller(t.app, null)('GET', `/v1/jobs/${job.id}/requirements`)).status).toBe(401);
    expect((await caller(t.app, null)('PUT', `/v1/jobs/${job.id}/requirements`, { docs: [], portuguese: null })).status).toBe(401);
  });

  it('does not exist while the switch is off', async () => {
    const off = await createTestApp();
    try {
      const owner = await signUp(off, { name: 'Off Req Owner' });
      await owner.call('POST', '/v1/companies', { name: 'Off Req Farm Lda', city: 'Alentejo', about: '' });
      const job = (await owner.call('POST', '/v1/jobs', { title: 'Picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json;
      expect((await owner.call('GET', `/v1/jobs/${job.id}/requirements`)).status).toBe(404);
      expect((await owner.call('PUT', `/v1/jobs/${job.id}/requirements`, { docs: [], portuguese: null })).status).toBe(404);
      expect((await owner.call('POST', '/v1/me/document-requests/on-apply', { jobId: job.id, kinds: ['nif'], days: 7 })).status).toBe(404);
    } finally {
      await off.close();
    }
  });
});

describe('sharing papers in the same step as applying', () => {
  async function ready(over: { docs?: string[]; verified?: boolean } = {}) {
    const e = await employer(`Apply Farm ${Math.random().toString(36).slice(2, 6)}`, over.verified ?? true);
    await setReq(e.owner, e.job.id, { docs: over.docs ?? ['nif', 'passport'], portuguese: null });
    const worker = await signUp(t, { name: 'Applying Worker' });
    expect((await worker.call('PUT', '/v1/cv', { fullName: 'Applying Worker', phone: '+351 912 000 111', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Picking' })).status).toBe(200);
    return { ...e, worker };
  }
  const share = (w: Person, jobId: string, body: Record<string, unknown> = {}) => w.call('POST', '/v1/me/document-requests/on-apply', { jobId, kinds: ['nif'], days: 14, ...body });

  it('shares only what the job lists and the worker chose, with the number hidden, and tells the company', async () => {
    const { owner, job, worker } = await ready();
    await addDoc(worker, { kind: 'nif', number: VALID_NIF });
    await addDoc(worker, { kind: 'passport', fileId: await photo(worker) });
    expect((await worker.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(201);
    const r = await share(worker, job.id);
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ status: 'allowed', shared: ['nif'], stoppedAt: null, job: { id: job.id } }); // the passport was not chosen
    const days = (Date.parse(r.json.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThan(14.1);

    const seen = (await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items;
    expect(seen).toHaveLength(1);
    expect(seen[0].items).toEqual([expect.objectContaining({ kind: 'nif', last3: VALID_NIF.slice(-3), numberShown: false })]);
    expect(JSON.stringify(seen)).not.toContain(VALID_NIF);
    expect((await owner.call('GET', '/v1/notifications')).json.items.some((n: { type: string; data: { status?: string } }) => n.type === 'document_request' && n.data.status === 'allowed')).toBe(true);
    expect((await worker.call('GET', '/v1/me/document-requests')).json.items[0]).toMatchObject({ status: 'allowed', shared: ['nif'] });

    // The worker can stop it like any other share, and then choose again.
    expect((await share(worker, job.id)).json.error.code).toBe('already_shared');
    expect((await worker.call('POST', `/v1/me/document-requests/${r.json.id}/stop`)).status).toBe(200);
    expect((await share(worker, job.id, { kinds: ['nif', 'passport'], days: 7 })).status).toBe(201);
  });

  it('says no to a paper the job does not list, a paper that is not in the box, and a job that was not applied for', async () => {
    const { job, worker } = await ready({ docs: ['nif'] });
    expect((await share(worker, job.id)).json.error.code).toBe('apply_first');
    await worker.call('POST', `/v1/jobs/${job.id}/apply`, {});
    expect((await share(worker, job.id)).json.error.code).toBe('missing_document'); // the NIF is not in the box yet
    await addDoc(worker, { kind: 'passport', fileId: await photo(worker) });
    expect((await share(worker, job.id, { kinds: ['passport'] })).json.error.code).toBe('not_listed'); // the job does not list the passport
    expect((await share(worker, job.id, { kinds: [] })).status).toBe(400);
    expect((await share(worker, job.id, { days: 3 })).status).toBe(400); // 7, 14 or 30
    expect((await share(worker, '00000000-0000-4000-8000-000000000000')).status).toBe(422);
  });

  it('is not possible for a company that is not verified (or not any more), and not when a request already waits', async () => {
    const closed = await ready({ verified: false });
    await addDoc(closed.worker, { kind: 'nif', number: VALID_NIF });
    await closed.worker.call('POST', `/v1/jobs/${closed.job.id}/apply`, {});
    expect((await share(closed.worker, closed.job.id)).json.error.code).toBe('company_not_verified');

    const open = await ready({ docs: ['nif'] });
    await addDoc(open.worker, { kind: 'nif', number: VALID_NIF });
    await open.worker.call('POST', `/v1/jobs/${open.job.id}/apply`, {});
    expect((await open.owner.call('POST', '/v1/companies/mine/document-requests', { jobId: open.job.id, workerId: open.worker.id, kinds: ['nif'] })).status).toBe(201);
    expect((await share(open.worker, open.job.id)).json.error.code).toBe('request_open');
  });

  it('asks for a login', async () => {
    expect((await caller(t.app, null)('POST', '/v1/me/document-requests/on-apply', { jobId: '00000000-0000-4000-8000-000000000000', kinds: ['nif'], days: 7 })).status).toBe(401);
  });
});
