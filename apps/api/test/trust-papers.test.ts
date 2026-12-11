import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isValidPtNiss, isValidPtTaxId } from '@banglarmokh/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp, makePaperPhoto, privateUpload, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true' });
});
afterAll(async () => {
  await t.close();
});

/* ---------- small helpers (all numbers here are invented and only pass the check digit) ---------- */

const VALID_NIF = String([...Array(1000).keys()].map((i) => 200_000_000 + i * 13).find((n) => isValidPtTaxId(String(n))));
const VALID_NISS = String([...Array(2000).keys()].map((i) => 12_345_678_000 + i).find((n) => isValidPtNiss(String(n))));
const privateDir = () => t.deps.config.privateDir;
const files = () => readdirSync(privateDir());

async function photo(p: Person, purpose: 'vault' | 'check' = 'vault'): Promise<string> {
  const r = await privateUpload(t, p, purpose, await makePaperPhoto());
  expect(r.status).toBe(201);
  return r.json.id as string;
}
const addDoc = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/me/documents', body);
const FUTURE = '2030-06-30';

/** A company that a person of the team has checked (it may ask for papers), with one job that lists the papers it needs. */
async function verifiedEmployer(docs: string[] = ['residence_permit', 'nif', 'passport'], name = 'Employer') {
  const owner = await signUp(t, { name });
  const created = await owner.call('POST', '/v1/companies', { name: `${name} Farm Lda`, city: 'Alentejo', about: 'Fruit farm' });
  expect(created.status).toBe(201);
  const company = created.json as { id: string };
  await t.deps.db.companies.setVerified(company.id, new Date().toISOString());
  const job = (await owner.call('POST', '/v1/jobs', { title: 'Fruit picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '€1,000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
  await t.deps.db.checks.jobRequirements.put({ jobId: job.id, docs: JSON.stringify(docs), portuguese: null, updatedAt: new Date().toISOString() });
  return { owner, company, job };
}
async function applicant(job: { id: string }, name = 'Worker') {
  const w = await signUp(t, { name });
  expect((await w.call('PUT', '/v1/cv', { fullName: name, phone: '+351 912 000 111', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Picking' })).status).toBe(200);
  expect((await w.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(201);
  return w;
}
/** A worker who applied and who keeps a permit, a NIF and a passport in the box. */
async function workerWithPapers(job: { id: string }, name = 'Worker') {
  const w = await applicant(job, name);
  const permit = await addDoc(w, { kind: 'residence_permit', fileId: await photo(w), validUntil: FUTURE });
  const nif = await addDoc(w, { kind: 'nif', number: VALID_NIF });
  const passport = await addDoc(w, { kind: 'passport', fileId: await photo(w) });
  expect([permit.status, nif.status, passport.status]).toEqual([201, 201, 201]);
  return { w, permit: permit.json, nif: nif.json, passport: passport.json };
}
const ask = (owner: Person, job: { id: string }, worker: Person, kinds: string[]) => owner.call('POST', '/v1/companies/mine/document-requests', { jobId: job.id, workerId: worker.id, kinds });
async function view(owner: Person, shareId: string) {
  const link = await owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`);
  if (link.status !== 200) return { link, image: null as null };
  const image = await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${link.json.token}`, headers: { authorization: `Bearer ${owner.token}` } });
  return { link, image };
}

describe('the private photo upload', () => {
  it('saves a locked copy in the private folder, never in the public uploads folder', async () => {
    const p = await signUp(t);
    const before = files().length;
    const original = await makePaperPhoto();
    const r = await privateUpload(t, p, 'vault', original);
    expect(r.status).toBe(201);
    expect(Object.keys(r.json)).toEqual(['id']); // only an id comes back: no address to read the photo with
    expect(files()).toHaveLength(before + 1);
    const stored = readFileSync(join(privateDir(), `${r.json.id}.bin`));
    expect(stored.includes(Buffer.from('JFIF'))).toBe(false); // not a readable picture
    expect(stored.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(false);
    expect(readdirSync(t.deps.config.uploadDir)).toHaveLength(0); // nothing in the public folder
    expect((await t.app.inject({ method: 'GET', url: `/uploads/${r.json.id}.bin` })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: `/v1/private-files/${r.json.id}`, headers: { authorization: `Bearer ${p.token}` } })).statusCode).toBe(404); // there is no way to read it back
  });

  it('needs a login, accepts only photos and refuses the 11th photo of a day', async () => {
    const p = await signUp(t);
    expect((await privateUpload(t, null, 'vault', await makePaperPhoto())).status).toBe(401);
    expect((await privateUpload(t, p, 'vault', Buffer.from('%PDF-1.4 not a photo, but long enough to look at'))).status).toBe(422);
    expect((await privateUpload(t, p, 'vault', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>   '))).status).toBe(422);
    const bad = await t.app.inject({ method: 'POST', url: '/v1/private-files?purpose=public', headers: { authorization: `Bearer ${p.token}` } });
    expect(bad.statusCode).toBe(400); // only "vault" and "check"
    for (let i = 0; i < 10; i += 1) expect((await privateUpload(t, p, 'check', await makePaperPhoto(40, 30))).status).toBe(201);
    expect((await privateUpload(t, p, 'check', await makePaperPhoto(40, 30))).status).toBe(429);
  });
});

describe('the papers box', () => {
  it('keeps a NIF as a number (locked) and shows only the last 3 characters', async () => {
    const p = await signUp(t);
    const r = await addDoc(p, { kind: 'nif', number: VALID_NIF.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ kind: 'nif', status: 'added', last3: VALID_NIF.slice(-3), hasFile: false, checkedAt: null });
    expect(JSON.stringify(r.json)).not.toContain(VALID_NIF);
    const row = await t.deps.db.papers.documents.byId(r.json.id);
    expect(row?.numberSealed).toBeTruthy();
    expect(row?.numberSealed).not.toContain(VALID_NIF); // locked
    expect(row?.numberHash).toMatch(/^[0-9a-f]{64}$/);
    expect(t.deps.vault.openText('number', row!.numberSealed!, `doc:${row!.id}`)).toBe(VALID_NIF);
    const list = await p.call('GET', '/v1/me/documents');
    expect(JSON.stringify(list.json)).not.toContain(VALID_NIF);
  });

  it('refuses a wrong NIF or NISS, a permit without a photo or an end date, and a paper without a photo', async () => {
    const p = await signUp(t);
    const wrong = String(Number(VALID_NIF) + 1);
    expect((await addDoc(p, { kind: 'nif', number: wrong })).status).toBe(400);
    expect((await addDoc(p, { kind: 'nif' })).status).toBe(400);
    expect((await addDoc(p, { kind: 'niss', number: String(Number(VALID_NISS) + 1) })).status).toBe(400);
    expect((await addDoc(p, { kind: 'niss', number: VALID_NISS })).status).toBe(201);
    expect((await addDoc(p, { kind: 'residence_permit', fileId: await photo(p) })).status).toBe(400); // the last day is needed
    expect((await addDoc(p, { kind: 'residence_permit', validUntil: FUTURE })).status).toBe(400); // and a photo
    expect((await addDoc(p, { kind: 'passport' })).status).toBe(400);
    expect((await addDoc(p, { kind: 'criminal_record', fileId: await photo(p) })).status).toBe(400); // never collected
  });

  it('keeps one passport, but many training papers, and no more than 20 papers', async () => {
    const p = await signUp(t);
    expect((await addDoc(p, { kind: 'passport', fileId: await photo(p) })).status).toBe(201);
    expect((await addDoc(p, { kind: 'passport', fileId: await photo(p) })).json.error.code).toBe('document_exists');
    for (let i = 0; i < 5; i += 1) expect((await addDoc(p, { kind: 'training', fileId: await photo(p) })).status).toBe(201);
    expect(((await p.call('GET', '/v1/me/documents')).json.items as unknown[]).length).toBe(6);
    // fill up to 20 (the photo limit is 10 a day, so use papers that need no photo: they cannot repeat, so add trainings by the repo)
    const now = new Date().toISOString();
    for (let i = 0; i < 14; i += 1) await t.deps.db.papers.documents.insert({ id: `018f0000-0000-7000-8000-${String(900 + i).padStart(12, '0')}`, userId: p.id, kind: 'training', status: 'added', fileId: null, numberSealed: null, numberHash: null, last3: null, validUntil: null, checkedAt: null, checkedBy: null, createdAt: now, updatedAt: now });
    expect((await addDoc(p, { kind: 'training', number: null, fileId: await photo(p) })).json.error.code).toBe('too_many_documents');
  });

  it("cannot use another person's photo, or one photo twice", async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const fileOfA = await photo(a);
    expect((await addDoc(b, { kind: 'passport', fileId: fileOfA })).json.error.code).toBe('bad_file');
    expect((await addDoc(a, { kind: 'passport', fileId: fileOfA })).status).toBe(201);
    expect((await addDoc(a, { kind: 'training', fileId: fileOfA })).json.error.code).toBe('bad_file'); // used once only
    const check = await photo(a, 'check');
    expect((await addDoc(a, { kind: 'training', fileId: check })).json.error.code).toBe('bad_file'); // a check-box photo is not a vault paper
    expect((await addDoc(a, { kind: 'training', fileId: '018f0000-0000-7000-8000-00000000dead' })).json.error.code).toBe('bad_file');
  });

  it('shows a person only their own papers and lets only them remove one (the photo goes too)', async () => {
    const a = await signUp(t);
    const b = await signUp(t);
    const fileId = await photo(a);
    const doc = (await addDoc(a, { kind: 'passport', fileId })).json;
    expect(((await b.call('GET', '/v1/me/documents')).json.items as unknown[]).length).toBe(0);
    expect((await b.call('DELETE', `/v1/me/documents/${doc.id}`)).status).toBe(404);
    expect(files()).toContain(`${fileId}.bin`);
    expect((await a.call('DELETE', `/v1/me/documents/${doc.id}`)).status).toBe(200);
    expect(files()).not.toContain(`${fileId}.bin`);
    expect(await t.deps.db.privateFiles.byId(fileId)).toBeUndefined();
    expect((await a.call('GET', '/v1/me/documents')).json.items).toEqual([]);
  });

  it('needs a login on every route', async () => {
    for (const [method, url] of [['GET', '/v1/me/documents'], ['POST', '/v1/me/documents'], ['DELETE', '/v1/me/documents/018f0000-0000-7000-8000-000000000001'], ['GET', '/v1/me/document-requests']] as const) {
      expect((await t.app.inject({ method, url })).statusCode).toBe(401);
    }
  });
});

describe('a company asks for papers', () => {
  it('only a checked company can ask, only for its own job, only an applicant, only the papers its job lists', async () => {
    const { owner, job } = await verifiedEmployer(['residence_permit', 'nif']);
    const w = await applicant(job);
    const stranger = await signUp(t);
    expect((await ask(owner, job, w, ['passport'])).json.error.code).toBe('not_listed'); // not on the job list
    expect((await ask(owner, job, w, [])).status).toBe(400);
    expect((await ask(owner, job, stranger, ['nif'])).status).toBe(404); // did not apply
    const other = await verifiedEmployer(['nif'], 'Other');
    expect((await ask(other.owner, job, w, ['nif'])).status).toBe(404); // not their job
    const unchecked = await signUp(t);
    expect((await unchecked.call('POST', '/v1/companies', { name: 'Fresh Lda', city: 'Porto', about: '' })).status).toBe(201);
    expect((await ask(unchecked, job, w, ['nif'])).json.error.code).toBe('company_not_verified');
    const noCompany = await signUp(t);
    expect((await ask(noCompany, job, w, ['nif'])).json.error.code).toBe('no_company');

    const ok = await ask(owner, job, w, ['nif', 'residence_permit', 'nif']);
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ status: 'pending', kinds: ['nif', 'residence_permit'], worker: { id: w.id }, job: { id: job.id } });
    expect((await ask(owner, job, w, ['nif'])).json.error.code).toBe('request_open'); // one open request for each job and person
    expect((await w.call('GET', '/v1/notifications')).json.items.some((n: any) => n.type === 'document_request' && n.data.status === 'pending')).toBe(true);
  });

  it('stops a suspended company and a company that lost its check', async () => {
    const { owner, company, job } = await verifiedEmployer(['nif']);
    const w = await applicant(job);
    await t.deps.db.companies.setSuspended(company.id, new Date().toISOString(), new Date().toISOString());
    expect((await ask(owner, job, w, ['nif'])).json.error.code).toBe('company_suspended');
    await t.deps.db.companies.setSuspended(company.id, null, new Date().toISOString());
    await t.deps.db.companies.setVerified(company.id, null);
    expect((await ask(owner, job, w, ['nif'])).json.error.code).toBe('company_not_verified');
  });

  it('limits how many requests one company sends in a day', async () => {
    const { owner, job } = await verifiedEmployer(['nif']);
    const now = new Date().toISOString();
    const company = (await t.deps.db.companies.byOwner(owner.id))!;
    for (let i = 0; i < 30; i += 1) {
      const w = await signUp(t);
      await t.deps.db.papers.requests.insert({ id: `018f0000-0000-7000-8000-${String(5000 + i).padStart(12, '0')}`, companyId: company.id, jobId: job.id, workerId: w.id, kinds: '["nif"]', status: 'declined', createdAt: now, answeredAt: now });
    }
    const w = await applicant(job);
    expect((await ask(owner, job, w, ['nif'])).status).toBe(429);
  });

  it('can take back a request nobody answered, and only its own', async () => {
    const { owner, job } = await verifiedEmployer(['nif']);
    const other = await verifiedEmployer(['nif'], 'Other');
    const w = await applicant(job);
    const r = (await ask(owner, job, w, ['nif'])).json;
    expect((await other.owner.call('DELETE', `/v1/companies/mine/document-requests/${r.id}`)).status).toBe(404);
    expect((await owner.call('DELETE', `/v1/companies/mine/document-requests/${r.id}`)).status).toBe(200);
    expect((await owner.call('DELETE', `/v1/companies/mine/document-requests/${r.id}`)).status).toBe(404); // only once
    expect((await w.call('GET', '/v1/me/document-requests')).json.items[0].status).toBe('withdrawn');
    expect((await w.call('POST', `/v1/me/document-requests/${r.id}/allow`, { kinds: ['nif'], days: 14 })).json.error.code).toBe('already_answered');
  });
});

describe('the worker decides, the company looks at a marked copy', () => {
  it('allows part of what was asked, then the company sees the papers and never the real file or the full number', async () => {
    const { owner, job } = await verifiedEmployer(['residence_permit', 'nif', 'passport']);
    const { w, permit, passport } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['residence_permit', 'nif', 'passport'])).json;

    const inbox = (await w.call('GET', '/v1/me/document-requests')).json.items[0];
    expect(inbox).toMatchObject({ id: req.id, status: 'pending', company: { name: 'Employer Farm Lda', verified: true }, job: { id: job.id }, shared: [], views: [] });
    expect(Object.keys(inbox.company).sort()).toEqual(['id', 'name', 'verified']); // no phone, no owner

    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['driving_licence'], days: 14 })).json.error.code).toBe('not_asked');
    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['nif'], days: 3 })).status).toBe(400); // 7, 14 or 30 days
    const allowed = await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['residence_permit', 'nif'], days: 14 });
    expect(allowed.status).toBe(200);
    expect(allowed.json).toMatchObject({ status: 'allowed', shared: ['residence_permit', 'nif'], stoppedAt: null, views: [] });
    const days = (Date.parse(allowed.json.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThan(14.1);
    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['nif'], days: 14 })).json.error.code).toBe('already_answered');
    expect((await owner.call('GET', '/v1/notifications')).json.items.some((n: any) => n.type === 'document_request' && n.data.status === 'allowed')).toBe(true);

    const shared = (await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items;
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({ requestId: req.id, worker: { id: w.id }, job: { id: job.id } });
    const kinds = shared[0].items.map((i: any) => i.kind).sort();
    expect(kinds).toEqual(['nif', 'residence_permit']); // the passport was asked for but not allowed
    const nifItem = shared[0].items.find((i: any) => i.kind === 'nif');
    expect(nifItem).toMatchObject({ last3: VALID_NIF.slice(-3), canView: false, numberShown: false }); // a number the worker did not agree to show
    expect(shared[0].items.find((i: any) => i.kind === 'residence_permit')).toMatchObject({ canView: true, validUntil: FUTURE, status: 'added' });
    const text = JSON.stringify(shared);
    expect(text).not.toContain(VALID_NIF);
    expect(text).not.toContain(permit.id); // the company does not even get the id of the worker's paper
    expect(text).not.toContain(passport.id);
    expect(text).not.toMatch(/fileId|numberSealed|wrappedKey|\.bin/);
  });

  it('shows a copy with the name of the company on it, one time, to the one person who asked', async () => {
    const { owner, job } = await verifiedEmployer(['residence_permit']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['residence_permit'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['residence_permit'], days: 7 });
    const shareId = (await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items[0].items[0].shareId;

    const looked = await view(owner, shareId);
    expect(looked.link.json.token).toMatch(/^[A-Za-z0-9_-]{30,64}$/);
    const minutes = (Date.parse(looked.link.json.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(4);
    expect(minutes).toBeLessThanOrEqual(5);
    expect(looked.image!.statusCode).toBe(200);
    expect(looked.image!.headers['content-type']).toBe('image/jpeg');
    expect(looked.image!.headers['cache-control']).toContain('no-store');
    expect(looked.image!.headers['x-content-type-options']).toBe('nosniff');
    const meta = await sharp(looked.image!.rawPayload).metadata();
    expect(meta.format).toBe('jpeg');
    // the marked copy is NOT the worker's photo: it is a new picture with the mark drawn over it
    const original = await makePaperPhoto();
    const plain = await sharp(original).resize(meta.width, meta.height).jpeg({ quality: 78 }).raw().toBuffer();
    const marked = await sharp(looked.image!.rawPayload).raw().toBuffer();
    let changed = 0;
    for (let i = 0; i < Math.min(plain.length, marked.length); i += 3) if (Math.abs((plain[i] ?? 0) - (marked[i] ?? 0)) > 25) changed += 1;
    expect(changed).toBeGreaterThan((plain.length / 3) * 0.03); // a real part of the picture is covered by the mark
    expect(looked.image!.rawPayload.includes(Buffer.from('Employer Farm'))).toBe(false); // the mark is drawn into the pixels, not written as a text label

    // the same link a second time: gone
    const again = await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${looked.link.json.token}`, headers: { authorization: `Bearer ${owner.token}` } });
    expect(again.statusCode).toBe(404);
    // somebody else holding the link (a person with their own login) gets nothing
    const second = await owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`);
    const thief = await signUp(t);
    expect((await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${second.json.token}`, headers: { authorization: `Bearer ${thief.token}` } })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${second.json.token}` })).statusCode).toBe(401);
    // ... and the owner can still use it (the thief did not use it up)
    expect((await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${second.json.token}`, headers: { authorization: `Bearer ${owner.token}` } })).statusCode).toBe(200);
  });

  it('refuses a link that ran out, and writes every real look in the log the worker can read', async () => {
    const { owner, job } = await verifiedEmployer(['residence_permit']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['residence_permit'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['residence_permit'], days: 7 });
    const shareId = (await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items[0].items[0].shareId;

    // a link that was asked for but never opened is not a look
    const unused = (await owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`)).json;
    expect((await w.call('GET', '/v1/me/document-requests')).json.items[0].views).toEqual([]);
    // six minutes later the link is dead
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 60_000 });
    try {
      const late = await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${unused.token}`, headers: { authorization: `Bearer ${owner.token}` } });
      expect(late.statusCode).toBe(404);
    } finally {
      vi.useRealTimers();
    }
    expect((await w.call('GET', '/v1/me/document-requests')).json.items[0].views).toEqual([]); // a dead link is no look either

    expect((await view(owner, shareId)).image!.statusCode).toBe(200);
    expect((await view(owner, shareId)).image!.statusCode).toBe(200);
    const log = (await w.call('GET', '/v1/me/document-requests')).json.items[0].views;
    expect(log).toHaveLength(2); // every real look, one line each
    expect(log[0]).toMatchObject({ kind: 'residence_permit' });
    expect(Object.keys(log[0]).sort()).toEqual(['at', 'kind']); // no name of a person, no address
  });

  it('ends at once when the worker taps Stop, but keeps the log', async () => {
    const { owner, job } = await verifiedEmployer(['residence_permit']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['residence_permit'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['residence_permit'], days: 30 });
    const shareId = (await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items[0].items[0].shareId;
    const link = (await owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`)).json; // a link was already made ...
    expect((await view(owner, shareId)).image!.statusCode).toBe(200);

    const stranger = await signUp(t);
    expect((await stranger.call('POST', `/v1/me/document-requests/${req.id}/stop`)).status).toBe(404); // only the worker
    const stopped = await w.call('POST', `/v1/me/document-requests/${req.id}/stop`);
    expect(stopped.status).toBe(200);
    expect(stopped.json.stoppedAt).toBeTruthy();
    expect(stopped.json.views).toHaveLength(1); // the log stays
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]);
    expect((await owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`)).status).toBe(404);
    // ... and the link that was made before the stop does not work any more
    expect((await t.app.inject({ method: 'GET', url: `/v1/companies/mine/private-view/${link.token}`, headers: { authorization: `Bearer ${owner.token}` } })).statusCode).toBe(404);
  });

  it('ends by itself on the end day', async () => {
    const { owner, job } = await verifiedEmployer(['nif']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['nif'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['nif'], days: 7, showNumbers: true });
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toHaveLength(1);
    const share = (await t.deps.db.papers.shares.ofRequests([req.id]))[0]!;
    const companyId = (await t.deps.db.companies.byOwner(owner.id))!.id;
    const day = 86_400_000;
    expect(await t.deps.db.papers.shares.liveOfCompany(share.id, companyId, new Date(Date.now() + 6 * day).toISOString())).toBeDefined();
    expect(await t.deps.db.papers.shares.liveOfCompany(share.id, companyId, new Date(Date.now() + 8 * day).toISOString())).toBeUndefined(); // day 8: over
  });

  it('shows a NIF only when the worker said "show the number", as a marked picture', async () => {
    const { owner, job } = await verifiedEmployer(['nif']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['nif'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['nif'], days: 14, showNumbers: true });
    const item = (await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items[0].items[0];
    expect(item).toMatchObject({ kind: 'nif', canView: true, numberShown: true, last3: VALID_NIF.slice(-3) });
    expect(JSON.stringify(item)).not.toContain(VALID_NIF);
    const looked = await view(owner, item.shareId);
    expect(looked.image!.statusCode).toBe(200);
    expect((await sharp(looked.image!.rawPayload).metadata()).format).toBe('jpeg');
  });

  it('keeps a company away from the papers of another company, and from a paper the worker removed', async () => {
    const a = await verifiedEmployer(['residence_permit']);
    const b = await verifiedEmployer(['residence_permit'], 'Rival');
    const { w } = await workerWithPapers(a.job);
    const req = (await ask(a.owner, a.job, w, ['residence_permit'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['residence_permit'], days: 14 });
    const shareId = (await a.owner.call('GET', '/v1/companies/mine/shared-papers')).json.items[0].items[0].shareId;
    expect((await b.owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]);
    expect((await b.owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`)).status).toBe(404); // another company's share
    expect((await w.call('POST', `/v1/companies/mine/shares/${shareId}/view`)).status).toBe(422); // a worker has no company

    const docs = (await w.call('GET', '/v1/me/documents')).json.items;
    const permit = docs.find((d: any) => d.kind === 'residence_permit');
    await w.call('DELETE', `/v1/me/documents/${permit.id}`);
    expect((await a.owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]);
    expect((await a.owner.call('POST', `/v1/companies/mine/shares/${shareId}/view`)).status).toBe(404);
  });

  it('closes every share when the company loses its check', async () => {
    const { owner, company, job } = await verifiedEmployer(['residence_permit']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['residence_permit'])).json;
    await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['residence_permit'], days: 14 });
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toHaveLength(1);
    await t.deps.db.companies.setVerified(company.id, null);
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]);
    expect((await w.call('GET', '/v1/me/document-requests')).json.items[0].company.verified).toBe(false);
    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/stop`)).status).toBe(200);
  });

  it('lets the worker say no, and then nothing is shared', async () => {
    const { owner, job } = await verifiedEmployer(['nif']);
    const { w } = await workerWithPapers(job);
    const req = (await ask(owner, job, w, ['nif'])).json;
    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/decline`)).json.status).toBe('declined');
    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/decline`)).json.error.code).toBe('already_answered');
    expect((await w.call('POST', `/v1/me/document-requests/${req.id}/stop`)).status).toBe(403);
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]);
    expect((await owner.call('GET', '/v1/notifications')).json.items.some((n: any) => n.type === 'document_request' && n.data.status === 'declined')).toBe(true);
    // a new request can follow a "no"
    expect((await ask(owner, job, w, ['nif'])).status).toBe(201);
  });

  it('asks the worker for a paper they do not have yet: nothing is shared', async () => {
    const { owner, job } = await verifiedEmployer(['passport', 'nif']);
    const w = await applicant(job);
    const req = (await ask(owner, job, w, ['passport'])).json;
    const r = await w.call('POST', `/v1/me/document-requests/${req.id}/allow`, { kinds: ['passport'], days: 14 });
    expect(r.json.error.code).toBe('missing_document');
    expect((await w.call('GET', '/v1/me/document-requests')).json.items[0].status).toBe('pending'); // still open
  });

  it('answers "not found" or "login needed" for everything else', async () => {
    const p = await signUp(t);
    const missing = '018f0000-0000-7000-8000-00000000abcd';
    expect((await p.call('POST', `/v1/me/document-requests/${missing}/allow`, { kinds: ['nif'], days: 7 })).status).toBe(404);
    expect((await p.call('POST', `/v1/me/document-requests/${missing}/decline`)).status).toBe(404);
    expect((await p.call('POST', `/v1/companies/mine/shares/${missing}/view`)).status).toBe(422);
    expect((await p.call('GET', `/v1/companies/mine/private-view/${'a'.repeat(32)}`)).status).toBe(404);
    expect((await p.call('GET', '/v1/companies/mine/private-view/short')).status).toBe(400);
    for (const [method, url] of [
      ['POST', '/v1/companies/mine/document-requests'], ['GET', '/v1/companies/mine/document-requests'], ['GET', '/v1/companies/mine/shared-papers'],
      ['POST', `/v1/companies/mine/shares/${missing}/view`], ['GET', `/v1/companies/mine/private-view/${'a'.repeat(32)}`], ['POST', `/v1/me/document-requests/${missing}/allow`],
    ] as const) expect((await t.app.inject({ method, url })).statusCode).toBe(401);
  });
});

describe('switched off', () => {
  it('has no routes at all while FEATURE_PRIVATE_DOCUMENTS is off', async () => {
    const off = await createTestApp();
    try {
      const p = await signUp(off);
      for (const [method, url] of [['GET', '/v1/me/documents'], ['GET', '/v1/me/document-requests'], ['GET', '/v1/companies/mine/shared-papers'], ['POST', '/v1/private-files?purpose=vault']] as const) {
        const res = await off.app.inject({ method, url, headers: { authorization: `Bearer ${p.token}` } });
        expect(res.statusCode).toBe(404);
      }
    } finally {
      await off.close();
    }
  });
});
