import { isValidPtTaxId } from '@banglarmokh/contracts';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { caller, createTestApp, makePaperPhoto, makeStaff, privateUpload, signUp, staffLogin, staffSession, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true', FEATURE_VERIFICATION: 'true', FEATURE_COMPANY_CHECKS: 'true' });
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  vi.useRealTimers();
});

/* ---------- small helpers (every number here is invented; the tax numbers only pass the check digit) ---------- */

const taxIds = [...Array(4000).keys()].map((i) => String(500_000_000 + i * 7)).filter((n) => isValidPtTaxId(n));
let taxIdCounter = 0;
const nextNipc = () => taxIds[taxIdCounter++]!;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const CODE = '4821-5530-9917';

type Staff = Awaited<ReturnType<typeof staffSession>>;

async function photo(p: Person, purpose: 'vault' | 'check' = 'check'): Promise<string> {
  const r = await privateUpload(t, p, purpose, await makePaperPhoto());
  expect(r.status).toBe(201);
  return r.json.id as string;
}

async function company(name: string, over: { nipc?: string | null; kind?: 'company' | 'agency' } = {}) {
  const owner = await signUp(t, { name: `Owner of ${name}` });
  const nipc = over.nipc === undefined ? nextNipc() : over.nipc;
  const created = await owner.call('POST', '/v1/companies', { name, city: 'Alentejo', about: 'A farm', ...(nipc ? { nipc } : {}) });
  expect(created.status).toBe(201);
  const id = created.json.id as string;
  if (over.kind === 'agency') expect((await owner.call('PUT', '/v1/companies/mine/kind', { kind: 'agency' })).status).toBe(200);
  return { owner, id, name, nipc };
}
type Firm = Awaited<ReturnType<typeof company>>;

const mine = async (f: Firm) => (await f.owner.call('GET', '/v1/companies/mine/checks')).json as {
  kind: string;
  items: Array<{ kind: string; status: string; checkedAt: string | null; expiresAt: string | null; note: string }>;
  complete: boolean;
  verified: boolean;
  suspended: boolean;
  licenceNo: string | null;
};
const statusOf = async (f: Firm, kind: string) => (await mine(f)).items.find((i) => i.kind === kind)!.status;

async function body(f: Firm, kind: string, over: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  switch (kind) {
    case 'nipc': return { kind };
    case 'registry': return { kind, code: CODE, ...over };
    case 'tax':
    case 'social_security': return { kind, fileId: await photo(f.owner), validUntil: day(600), ...over };
    case 'contact_person': return { kind, selfieFileId: await photo(f.owner), idFileId: await photo(f.owner), ...over };
    case 'licence': return { kind, licenceNo: 'AIT 1234/2025', ...over };
    default: throw new Error(kind);
  }
}
const submit = async (f: Firm, kind: string, over: Record<string, unknown> = {}) => f.owner.call('POST', '/v1/companies/mine/checks', await body(f, kind, over));

const queue = async (s: Staff) => (await s.call('GET', '/v1/staff/queue')).json.items as Array<{ kind: string; id: string; what: string; subject: string; warnings: string[] }>;
async function itemOf(s: Staff, subject: string, what: string) {
  const found = (await queue(s)).find((i) => i.subject === subject && i.what === what);
  expect(found, `no "${what}" item for ${subject}`).toBeTruthy();
  return found!;
}
const decide = (s: Staff, item: { kind: string; id: string }, payload: Record<string, unknown>) => s.call('POST', `/v1/staff/items/${item.kind}/${item.id}/decision`, payload);
const approve = async (s: Staff, f: Firm, kind: string, extra: Record<string, unknown> = {}) => {
  const res = await decide(s, await itemOf(s, f.name, kind), { decision: 'approve', ...extra });
  expect(res.status, JSON.stringify(res.json)).toBe(200);
};

const ALL = ['nipc', 'registry', 'tax', 'social_security', 'contact_person'];
/** A company that went through every check of its list. */
async function verified(name: string, over: Parameters<typeof company>[1] = {}, checker?: Staff) {
  const f = await company(name, over);
  const s = checker ?? (await staffSession(t, 'checker'));
  const kinds = over.kind === 'agency' ? [...ALL, 'licence'] : ALL;
  for (const kind of kinds) {
    const r = await submit(f, kind);
    expect(r.status, `${kind}: ${JSON.stringify(r.json)}`).toBe(201);
    await approve(s, f, kind);
  }
  expect((await mine(f)).verified).toBe(true);
  return { f, s };
}

/** Sign in again at the (moved) clock: a login lasts only one hour. */
async function relogin(p: Person) {
  const req = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { country: p.country, number: p.number } });
  expect(req.statusCode).toBe(200);
  const { challengeId, devCode } = req.json();
  const ver = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { country: p.country, number: p.number, challengeId, code: devCode } });
  expect(ver.statusCode).toBe(200);
  return caller(t.app, ver.json().accessToken);
}

/* ---------- the list ---------- */

describe('the checklist of a company', () => {
  it('has five checks for a company, all "missing" at the start, and a sixth (the licence) for an agency', async () => {
    const f = await company('List Farm Lda');
    const list = await mine(f);
    expect(list).toMatchObject({ kind: 'company', complete: false, verified: false, suspended: false, licenceNo: null });
    expect(list.items.map((i) => i.kind)).toEqual(ALL);
    expect(list.items.every((i) => i.status === 'missing' && i.note === '' && i.checkedAt === null)).toBe(true);
    const asAgency = (await f.owner.call('PUT', '/v1/companies/mine/kind', { kind: 'agency' })).json;
    expect(asAgency.kind).toBe('agency');
    expect(asAgency.items.map((i: { kind: string }) => i.kind)).toEqual([...ALL, 'licence']);
    expect((await f.owner.call('PUT', '/v1/companies/mine/kind', { kind: 'bank' })).status).toBe(400);
  });

  it('is only for the owner of a company', async () => {
    const nobody = await signUp(t);
    const r = await nobody.call('GET', '/v1/companies/mine/checks');
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe('no_company');
    expect((await nobody.call('POST', '/v1/companies/mine/checks', { kind: 'nipc' })).status).toBe(422);
    expect((await nobody.call('PUT', '/v1/companies/mine/kind', { kind: 'agency' })).status).toBe(422);
  });

  it('refuses a check that the page does not need, and the licence for a plain company', async () => {
    const f = await company('Plain Farm Lda');
    expect((await submit(f, 'licence')).json.error.code).toBe('not_needed');
    expect((await f.owner.call('POST', '/v1/companies/mine/checks', { kind: 'passport' })).status).toBe(400);
  });
});

describe('each check', () => {
  it('NIPC: needs the number on the page first, then waits for a person; only one waits at a time', async () => {
    const f = await company('No Number Lda', { nipc: null });
    expect((await submit(f, 'nipc')).json.error.code).toBe('nipc_missing');
    expect((await f.owner.call('PATCH', '/v1/companies/mine', { nipc: nextNipc() })).status).toBe(200);
    const sent = await submit(f, 'nipc');
    expect(sent.status).toBe(201);
    expect(sent.json.items.find((i: { kind: string }) => i.kind === 'nipc').status).toBe('pending');
    expect((await submit(f, 'nipc')).json.error.code).toBe('already_pending');
  });

  it('registry: the access code is locked while a checker looks, and wiped as soon as there is a decision', async () => {
    const f = await company('Registry Farm Lda');
    for (const bad of ['1234', '1234-5678-901', 'abcd-efgh-ijkl', '1234 5678 9012', '']) expect((await submit(f, 'registry', { code: bad })).status).toBe(400);
    const sent = await submit(f, 'registry');
    expect(sent.status).toBe(201);
    expect(JSON.stringify(sent.json)).not.toContain(CODE);
    expect(JSON.stringify(await mine(f))).not.toContain(CODE);
    const row = (await t.deps.db.checks.companyChecks.pending(f.id, 'registry'))!;
    expect(row.codeSealed).toBeTruthy();
    expect(JSON.stringify(row)).not.toContain(CODE); // locked in the database
    const checker = await staffSession(t);
    const item = await itemOf(checker, f.name, 'registry');
    const detail = (await checker.call('GET', `/v1/staff/items/company_check/${item.id}`)).json;
    expect(detail.accessCode).toBe(CODE); // the checker needs it to open the certificate online
    expect((await decide(checker, item, { decision: 'approve' })).status).toBe(200);
    expect((await t.deps.db.checks.companyChecks.byId(row.id))!.codeSealed).toBeNull(); // gone
    const after = (await t.app.inject({ method: 'GET', url: `/v1/staff/items/company_check/${item.id}`, headers: { authorization: `Bearer ${checker.token}` } }));
    expect(after.statusCode).toBe(404); // a checker sees only what waits
    const admin = await staffSession(t, 'admin');
    expect((await admin.call('GET', `/v1/staff/items/company_check/${item.id}`)).json.accessCode).toBeNull(); // not even an admin can read it afterwards
  });

  it('tax and social security: need a photo of the check box and a last day that is today or later, but within 2 years', async () => {
    const f = await company('Paper Farm Lda');
    const other = await signUp(t);
    expect((await submit(f, 'tax', { validUntil: day(-1) })).json.error.code).toBe('bad_date');
    expect((await submit(f, 'tax', { validUntil: day(800) })).json.error.code).toBe('bad_date');
    expect((await submit(f, 'tax', { validUntil: '30-06-2027' })).status).toBe(400);
    expect((await submit(f, 'tax', { fileId: await photo(f.owner, 'vault') })).json.error.code).toBe('bad_file'); // a photo of the papers box
    expect((await submit(f, 'tax', { fileId: await photo(other) })).json.error.code).toBe('bad_file'); // someone else's photo
    expect((await submit(f, 'tax', { fileId: '00000000-0000-4000-8000-000000000000' })).json.error.code).toBe('bad_file');
    expect((await submit(f, 'tax')).status).toBe(201);
    expect((await submit(f, 'social_security', { validUntil: day(0) })).status).toBe(201); // today is fine
  });

  it('tax: the checker sees the photo and the date, and the check lasts until the day printed on the paper', async () => {
    const f = await company('Tax Farm Lda');
    const typed = day(200);
    expect((await submit(f, 'tax', { validUntil: typed })).status).toBe(201);
    const checker = await staffSession(t);
    const item = await itemOf(checker, f.name, 'tax');
    const detail = (await checker.call('GET', `/v1/staff/items/company_check/${item.id}`)).json;
    expect(detail.reference).toBe(typed);
    expect(detail.files.map((x: { label: string }) => x.label)).toEqual(['tax']);
    const image = await t.app.inject({ method: 'GET', url: `/v1/staff/items/company_check/${item.id}/files/${detail.files[0].id}`, headers: { authorization: `Bearer ${checker.token}` } });
    expect(image.statusCode).toBe(200);
    expect((await sharp(image.rawPayload).metadata()).format).toBe('jpeg');
    // The checker read another date on the paper: that one counts.
    const read = day(120);
    expect((await decide(checker, item, { decision: 'approve', validUntil: read })).status).toBe(200);
    const state = (await mine(f)).items.find((i) => i.kind === 'tax')!;
    expect(state.status).toBe('ok');
    expect(state.expiresAt!.startsWith(read)).toBe(true);
    const file = await t.deps.db.privateFiles.byId(detail.files[0].id);
    const keep = (Date.parse(file!.deleteAfter!) - Date.now()) / 86_400_000;
    expect(keep).toBeGreaterThan(29);
    expect(keep).toBeLessThan(31); // the photo goes after 30 days, the result stays
  });

  it('contact person: two different photos of the check box', async () => {
    const f = await company('Contact Farm Lda');
    const same = await photo(f.owner);
    expect((await submit(f, 'contact_person', { selfieFileId: same, idFileId: same })).json.error.code).toBe('same_photo');
    const sent = await submit(f, 'contact_person');
    expect(sent.status).toBe(201);
    const checker = await staffSession(t);
    const item = await itemOf(checker, f.name, 'contact_person');
    const detail = (await checker.call('GET', `/v1/staff/items/company_check/${item.id}`)).json;
    expect(detail.files.map((x: { label: string }) => x.label)).toEqual(['selfie', 'id_paper']);
  });

  it('a checker can open only the photos of the item in front of them', async () => {
    const f = await company('Own Photos Lda');
    const g = await company('Other Photos Lda');
    await submit(f, 'tax');
    await submit(g, 'tax');
    const checker = await staffSession(t);
    const mineItem = await itemOf(checker, f.name, 'tax');
    const otherItem = await itemOf(checker, g.name, 'tax');
    const otherDetail = (await checker.call('GET', `/v1/staff/items/company_check/${otherItem.id}`)).json;
    const url = `/v1/staff/items/company_check/${mineItem.id}/files/${otherDetail.files[0].id}`;
    expect((await t.app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${checker.token}` } })).statusCode).toBe(404);
  });

  it('the tax number: warns the checker when the same number is on another page', async () => {
    const shared = nextNipc();
    const a = await company('Twin Farm A Lda', { nipc: shared });
    const b = await company('Twin Farm B Lda', { nipc: shared });
    await submit(a, 'nipc');
    await submit(b, 'nipc');
    const checker = await staffSession(t);
    expect((await itemOf(checker, a.name, 'nipc')).warnings).toEqual(['same_number_elsewhere']);
    const lone = await company('Lonely Farm Lda');
    await submit(lone, 'nipc');
    expect((await itemOf(checker, lone.name, 'nipc')).warnings).toEqual([]);
  });
});

describe('the "Verified" mark', () => {
  it('shows only when every check of the list is good; the worker sees what was checked, with dates, and nothing private', async () => {
    const f = await company('Mark Farm Lda');
    const checker = await staffSession(t);
    for (const kind of ALL.slice(0, 4)) {
      expect((await submit(f, kind)).status).toBe(201);
      await approve(checker, f, kind);
    }
    expect(await mine(f)).toMatchObject({ complete: false, verified: false });
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeNull();
    expect((await submit(f, 'contact_person')).status).toBe(201);
    await approve(checker, f, 'contact_person');
    expect(await mine(f)).toMatchObject({ complete: true, verified: true });
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeTruthy();

    const worker = await signUp(t);
    const trust = await worker.call('GET', `/v1/companies/${f.id}/trust`);
    expect(trust.status).toBe(200);
    expect(trust.json).toMatchObject({ name: 'Mark Farm Lda', city: 'Alentejo', kind: 'company', verified: true, suspended: false, agency: null });
    expect(trust.json.checks.map((c: { kind: string }) => c.kind)).toEqual(ALL);
    expect(trust.json.checks.every((c: { at: string }) => /^\d{4}-\d{2}-\d{2}/.test(c.at))).toBe(true);
    expect(JSON.stringify(trust.json)).not.toMatch(new RegExp(`${CODE}|fileId|numberHash|${f.nipc}`));

    const note = (await f.owner.call('GET', '/v1/notifications')).json.items.filter((n: { type: string }) => n.type === 'check_result');
    expect(note.length).toBe(5);
    expect(note[0]).toMatchObject({ target: { type: 'company_check' }, data: { status: 'approved' } });
  });

  it('asks a login for the page of a company, and says "not found" to a made-up id', async () => {
    const f = await company('Login Farm Lda');
    expect((await caller(t.app, null)('GET', `/v1/companies/${f.id}/trust`)).status).toBe(401);
    const worker = await signUp(t);
    expect((await worker.call('GET', '/v1/companies/00000000-0000-4000-8000-000000000000/trust')).status).toBe(404);
    expect((await worker.call('GET', '/v1/companies/not-an-id/trust')).status).toBe(400);
  });

  it('is lost at once when a person of the team takes one check back, and the papers shared with the company are closed', async () => {
    const { f, s } = await verified('Revoke Farm Lda');
    // A worker who allowed this company to see a paper.
    const job = (await f.owner.call('POST', '/v1/jobs', { title: 'Picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
    await t.deps.db.checks.jobRequirements.put({ jobId: job.id, docs: JSON.stringify(['nif']), portuguese: null, updatedAt: new Date().toISOString() });
    const worker = await signUp(t, { name: 'Sharing Worker' });
    expect((await worker.call('PUT', '/v1/cv', { fullName: 'Sharing Worker', phone: '+351 912 000 111', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Picking' })).status).toBe(200);
    expect((await worker.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(201);
    const nif = String(taxIds[taxIdCounter++]);
    expect((await worker.call('POST', '/v1/me/documents', { kind: 'nif', number: nif })).status).toBe(201);
    const asked = await f.owner.call('POST', '/v1/companies/mine/document-requests', { jobId: job.id, workerId: worker.id, kinds: ['nif'] });
    expect(asked.status).toBe(201);
    expect((await worker.call('POST', `/v1/me/document-requests/${asked.json.id}/allow`, { kinds: ['nif'], days: 30 })).status).toBe(200);
    expect((await t.deps.db.papers.shares.ofRequests([asked.json.id]))[0]!.stoppedAt).toBeNull();

    const admin = await staffSession(t, 'admin');
    const approved = (await t.deps.db.checks.companyChecks.list(f.id)).find((r) => r.kind === 'registry' && r.status === 'ok')!;
    const target = { kind: 'company_check', id: approved.id };
    expect((await s.call('POST', `/v1/staff/items/company_check/${approved.id}/revoke`, { note: 'The certificate belongs to another company' })).status).toBe(403);
    expect((await admin.call('POST', `/v1/staff/items/${target.kind}/${target.id}/revoke`, { note: 'x' })).status).toBe(400);
    // Nobody is told about a take-back that did not happen.
    expect((await f.owner.call('GET', '/v1/notifications')).json.items.filter((n: { data: { status?: string } }) => n.data.status === 'revoked')).toHaveLength(0);
    expect((await admin.call('POST', `/v1/staff/items/${target.kind}/${target.id}/revoke`, { note: 'The certificate belongs to another company' })).status).toBe(200);

    // The owner is told, in a fixed sentence: no word that the team wrote leaves the team.
    const told = (await f.owner.call('GET', '/v1/notifications')).json.items.filter((n: { data: { status?: string } }) => n.data.status === 'revoked');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ type: 'check_result', target: { type: 'company_check', id: approved.id }, data: { status: 'revoked', kind: 'registry' } });
    expect(JSON.stringify(told[0])).not.toContain('belongs to another company');
    // A worker of the app does not get it.
    expect((await worker.call('GET', '/v1/notifications')).json.items.filter((n: { type: string }) => n.type === 'check_result')).toHaveLength(0);

    const list = await mine(f);
    expect(list).toMatchObject({ verified: false, complete: false });
    const registry = list.items.find((i) => i.kind === 'registry')!;
    expect(registry.status).toBe('revoked');
    expect(registry.note).toBe(''); // what the team wrote stays inside the team
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeNull();
    expect((await t.deps.db.papers.shares.ofRequests([asked.json.id]))[0]!.stoppedAt).toBeTruthy();
    expect((await admin.call('POST', `/v1/staff/items/${target.kind}/${target.id}/revoke`, { note: 'once more please' })).status).toBe(409);
    // The company may send a new check of that kind.
    expect((await submit(f, 'registry')).status).toBe(201);
  });
});

describe('a checker says no', () => {
  it('needs a reason in plain words; the company reads it and may try again, and the old refusal goes', async () => {
    const f = await company('Refused Farm Lda');
    expect((await submit(f, 'registry')).status).toBe(201);
    const checker = await staffSession(t);
    const item = await itemOf(checker, f.name, 'registry');
    expect((await decide(checker, item, { decision: 'reject' })).status).toBe(422);
    expect((await decide(checker, item, { decision: 'reject', note: 'The code is not valid any more. Please make a new one.' })).status).toBe(200);
    const state = (await mine(f)).items.find((i) => i.kind === 'registry')!;
    expect(state).toMatchObject({ status: 'failed', note: 'The code is not valid any more. Please make a new one.' });
    expect((await t.deps.db.checks.companyChecks.byId(item.id))!.codeSealed).toBeNull(); // the code is wiped after a "no" too
    expect((await decide(checker, item, { decision: 'approve' })).status).toBe(409); // decided already
    expect((await submit(f, 'registry')).status).toBe(201);
    expect((await mine(f)).items.find((i) => i.kind === 'registry')!.status).toBe('pending');
    expect((await t.deps.db.checks.companyChecks.list(f.id)).filter((r) => r.kind === 'registry')).toHaveLength(1); // the refused one was replaced
  });
});

describe('an agency', () => {
  it('must also show its licence; changing the kind takes the mark away until it is checked', async () => {
    const { f, s } = await verified('Switch Farm Lda');
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeTruthy();
    const asAgency = (await f.owner.call('PUT', '/v1/companies/mine/kind', { kind: 'agency' })).json;
    expect(asAgency).toMatchObject({ kind: 'agency', verified: false, complete: false });
    expect(asAgency.items.find((i: { kind: string }) => i.kind === 'licence').status).toBe('missing');
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeNull();

    for (const bad of ['a', '<script>alert(1)</script>', 'x'.repeat(31), '']) expect((await submit(f, 'licence', { licenceNo: bad })).status).toBe(400);
    expect((await submit(f, 'licence', { licenceNo: '  AIT   1234/2025 ' })).status).toBe(201);
    const item = await itemOf(s, f.name, 'licence');
    expect((await s.call('GET', `/v1/staff/items/company_check/${item.id}`)).json.reference).toBe('AIT 1234/2025'); // the checker compares it with the official list
    await approve(s, f, 'licence');
    const list = await mine(f);
    expect(list).toMatchObject({ verified: true, licenceNo: 'AIT 1234/2025' });
    const licence = list.items.find((i) => i.kind === 'licence')!;
    const days = (Date.parse(licence.expiresAt!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(30); // looked at again every month
    expect(days).toBeLessThan(32);

    const worker = await signUp(t);
    const trust = (await worker.call('GET', `/v1/companies/${f.id}/trust`)).json;
    expect(trust).toMatchObject({ kind: 'agency', verified: true, agency: { licenceNo: 'AIT 1234/2025', workersPay: 0, placed: 0, openComplaints: 0 } });
    expect(trust.checks.map((c: { kind: string }) => c.kind)).toEqual([...ALL, 'licence']);

    // Going back to a plain company: the five checks are still good, so the mark stays.
    expect((await f.owner.call('PUT', '/v1/companies/mine/kind', { kind: 'company' })).json).toMatchObject({ kind: 'company', verified: true });
    expect((await worker.call('GET', `/v1/companies/${f.id}/trust`)).json.agency).toBeNull();
  });

  it('is suspended by 3 trusted reports about fees (other reasons do not count), until an admin reviews the case', async () => {
    const { f, s } = await verified('Fee Agency Lda', { kind: 'agency' });
    const job = (await f.owner.call('POST', '/v1/jobs', { title: 'Picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
    const report = async (reason: string) => (await signUp(t)).call('POST', '/v1/reports', { targetType: 'company', targetId: f.id, reason });

    for (let i = 0; i < 3; i += 1) expect((await report('scam')).status).toBe(200); // other reasons never suspend a company
    expect((await mine(f)).suspended).toBe(false);
    const sameReporter = await signUp(t);
    expect((await sameReporter.call('POST', '/v1/reports', { targetType: 'company', targetId: f.id, reason: 'fee' })).status).toBe(200);
    expect((await sameReporter.call('POST', '/v1/reports', { targetType: 'company', targetId: f.id, reason: 'fee' })).status).toBe(200); // the same person again: accepted, but counted once
    expect((await mine(f)).suspended).toBe(false);
    expect((await report('fee')).status).toBe(200);
    expect((await mine(f)).suspended).toBe(false); // two
    expect((await report('fee')).status).toBe(200); // three

    expect(await mine(f)).toMatchObject({ suspended: true, verified: false });
    expect((await t.deps.db.jobs.byId(job.id, f.owner.id))!.status).toBe('hidden');
    const worker = await signUp(t);
    expect((await worker.call('GET', `/v1/companies/${f.id}/trust`)).json).toMatchObject({ suspended: true, verified: false });
    expect((await f.owner.call('PUT', '/v1/companies/mine/kind', { kind: 'company' })).status).toBe(403);
    expect((await submit(f, 'registry')).status).toBe(403); // no new checks while the case is open

    // Only an admin sees the case.
    const admin = await staffSession(t, 'admin');
    const item = await itemOf(admin, f.name, 'suspension');
    expect(item.warnings).toEqual(['fee_reports']);
    expect((await queue(s)).some((i) => i.kind === 'suspension')).toBe(false);
    expect((await s.call('GET', `/v1/staff/items/suspension/${item.id}`)).status).toBe(404);
    expect((await s.call('POST', `/v1/staff/items/suspension/${item.id}/decision`, { decision: 'approve' })).status).toBe(404);
    expect((await admin.call('GET', `/v1/staff/items/suspension/${item.id}`)).json.reference).toBe('3'); // 3 open fee reports

    // The admin finds that the reports were right: the page stays closed. The reports are marked as acted on.
    expect((await decide(admin, item, { decision: 'reject', note: 'Fees confirmed' })).status).toBe(200);
    expect((await mine(f)).suspended).toBe(true);
    expect((await queue(admin)).some((i) => i.kind === 'suspension' && i.subject === f.name)).toBe(false);
  });

  it('can be let back by an admin: the mark returns if every check is still good, and the hidden jobs stay hidden', async () => {
    const { f } = await verified('Cleared Agency Lda', { kind: 'agency' });
    const job = (await f.owner.call('POST', '/v1/jobs', { title: 'Picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
    expect(job.id).toBeTruthy();
    for (let i = 0; i < 3; i += 1) expect((await (await signUp(t)).call('POST', '/v1/reports', { targetType: 'company', targetId: f.id, reason: 'fee' })).status).toBe(200);
    expect((await mine(f)).suspended).toBe(true);
    const admin = await staffSession(t, 'admin');
    const item = await itemOf(admin, f.name, 'suspension');
    expect((await decide(admin, item, { decision: 'approve' })).status).toBe(200);
    expect(await mine(f)).toMatchObject({ suspended: false, verified: true });
    expect((await t.deps.db.jobs.byId(job.id, f.owner.id))!.status).toBe('hidden'); // the company opens its jobs again by itself
    expect((await decide(admin, item, { decision: 'approve' })).status).toBe(404); // the case is closed
  });

  it('a company page cannot be reported while the switch is off', async () => {
    const off = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true' });
    try {
      const owner = await signUp(off, { name: 'Off Owner' });
      const created = await owner.call('POST', '/v1/companies', { name: 'Off Farm Lda', city: 'Alentejo', about: '' });
      const reporter = await signUp(off);
      expect((await reporter.call('POST', '/v1/reports', { targetType: 'company', targetId: created.json.id, reason: 'fee' })).status).toBe(404);
      expect((await owner.call('GET', '/v1/companies/mine/checks')).status).toBe(404);
      expect((await owner.call('PUT', '/v1/companies/mine/kind', { kind: 'agency' })).status).toBe(404);
      expect((await reporter.call('GET', `/v1/companies/${created.json.id}/trust`)).status).toBe(404);
    } finally {
      await off.close();
    }
  });
});

describe('a new name or a new tax number', () => {
  it('takes the mark away until the tax number and the registry are checked again (other edits do not)', async () => {
    const { f, s } = await verified('Rename Farm Lda');
    expect((await f.owner.call('PATCH', '/v1/companies/mine', { about: 'We grow apples', city: 'Algarve' })).status).toBe(200);
    expect((await mine(f)).verified).toBe(true); // a new text or city does not matter

    expect((await f.owner.call('PATCH', '/v1/companies/mine', { name: 'Rename Orchards Lda' })).status).toBe(200);
    const after = await mine(f);
    expect(after).toMatchObject({ verified: false, complete: false });
    expect(Object.fromEntries(after.items.map((i) => [i.kind, i.status]))).toEqual({ nipc: 'expired', registry: 'expired', tax: 'ok', social_security: 'ok', contact_person: 'ok' });
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeNull();

    const renamed: Firm = { ...f, name: 'Rename Orchards Lda' };
    for (const kind of ['nipc', 'registry']) {
      expect((await submit(renamed, kind)).status).toBe(201);
      await approve(s, renamed, kind);
    }
    expect((await mine(renamed)).verified).toBe(true);
  });

  it('also ends a check that still waits (so the checker never opens the old one), and wipes its code', async () => {
    const f = await company('Waiting Farm Lda');
    expect((await submit(f, 'registry')).status).toBe(201);
    const pending = (await t.deps.db.checks.companyChecks.pending(f.id, 'registry'))!;
    expect(pending.codeSealed).toBeTruthy();
    expect((await f.owner.call('PATCH', '/v1/companies/mine', { nipc: nextNipc() })).status).toBe(200);
    expect(await t.deps.db.checks.companyChecks.pending(f.id, 'registry')).toBeUndefined();
    expect((await t.deps.db.checks.companyChecks.byId(pending.id))).toMatchObject({ status: 'expired', codeSealed: null });
    const checker = await staffSession(t);
    expect((await queue(checker)).some((i) => i.id === pending.id)).toBe(false);
  });
});

describe('checks that run out', () => {
  it('keeps the mark while a renewal waits, allows the renewal only in the last 14 days, and starts again from the day of the new check', async () => {
    const { f } = await verified('Renew Farm Lda');
    const registry = (await mine(f)).items.find((i) => i.kind === 'registry')!;
    expect(registry.expiresAt).toBeTruthy();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 300 * 86_400_000 });
    f.owner.call = await relogin(f.owner);
    expect((await submit(f, 'registry')).json.error.code).toBe('already_checked'); // 65 days left: too early

    vi.setSystemTime(Date.now() + 55 * 86_400_000); // day 355: 10 days left
    f.owner.call = await relogin(f.owner);
    const renewal = await submit(f, 'registry');
    expect(renewal.status).toBe(201);
    expect(await mine(f)).toMatchObject({ verified: true, complete: true }); // the good one still counts while the new one waits
    expect((await statusOf(f, 'registry'))).toBe('ok');

    const checker = await staffSession(t, 'checker');
    await approve(checker, f, 'registry');
    const renewed = (await mine(f)).items.find((i) => i.kind === 'registry')!;
    expect(Date.parse(renewed.expiresAt!)).toBeGreaterThan(Date.parse(registry.expiresAt!) + 300 * 86_400_000);
    expect((await t.deps.db.checks.companyChecks.list(f.id)).filter((r) => r.kind === 'registry')).toHaveLength(1); // the old one was replaced
  });

  it('keeps the old good check until its end when the renewal is refused', async () => {
    const { f } = await verified('Refused Renewal Lda');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 360 * 86_400_000 });
    f.owner.call = await relogin(f.owner);
    expect((await submit(f, 'registry')).status).toBe(201);
    const checker = await staffSession(t, 'checker');
    expect((await decide(checker, await itemOf(checker, f.name, 'registry'), { decision: 'reject', note: 'The code does not open' })).status).toBe(200);
    expect(await mine(f)).toMatchObject({ verified: true, complete: true });
    expect(await statusOf(f, 'registry')).toBe('ok'); // the old check is good for 5 more days
  });
});

describe('every route of the company checks asks for a login', () => {
  it('answers 401 to a visitor, and 429 when someone changes the kind too often', async () => {
    const anon = caller(t.app, null);
    expect((await anon('GET', '/v1/companies/mine/checks')).status).toBe(401);
    expect((await anon('POST', '/v1/companies/mine/checks', { kind: 'nipc' })).status).toBe(401);
    expect((await anon('PUT', '/v1/companies/mine/kind', { kind: 'agency' })).status).toBe(401);
    const limited = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true', FEATURE_COMPANY_CHECKS: 'true', RATE_LIMIT: 'true' });
    try {
      const owner = await signUp(limited, { name: 'Limit Owner' });
      expect((await owner.call('POST', '/v1/companies', { name: 'Limit Farm Lda', city: 'Alentejo', about: '' })).status).toBe(201);
      const results: number[] = [];
      for (let i = 0; i < 6; i += 1) results.push((await owner.call('PUT', '/v1/companies/mine/kind', { kind: i % 2 === 0 ? 'agency' : 'company' })).status);
      expect(results).toEqual([200, 200, 200, 200, 200, 429]);
    } finally {
      await limited.close();
    }
  });

  it('a staff login cannot be used on these routes, and a person login cannot be used on the staff routes', async () => {
    const f = await company('Token Farm Lda');
    const account = await makeStaff(t);
    const token = (await staffLogin(t, account)).json.token as string;
    expect((await caller(t.app, token)('GET', '/v1/companies/mine/checks')).status).toBe(401);
    expect((await f.owner.call('GET', '/v1/staff/queue')).status).toBe(401);
  });
});
