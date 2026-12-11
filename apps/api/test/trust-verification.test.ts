import { isValidPtNiss, isValidPtTaxId } from '@banglarmokh/contracts';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildMyVerification } from '../src/modules/trust/verification.js';
import { trustTicks } from '../src/modules/profile/service.js';
import { caller, createTestApp, makePaperPhoto, makeStaff, privateUpload, signUp, staffCode, staffLogin, staffSession, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true', FEATURE_VERIFICATION: 'true' });
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  vi.useRealTimers();
});

const VALID_NIF = String([...Array(1000).keys()].map((i) => 200_000_000 + i * 13).find((n) => isValidPtTaxId(String(n))));
const VALID_NISS = String([...Array(2000).keys()].map((i) => 12_345_678_000 + i).find((n) => isValidPtNiss(String(n))));
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function photo(p: Person, purpose: 'vault' | 'check'): Promise<string> {
  const r = await privateUpload(t, p, purpose, await makePaperPhoto());
  expect(r.status).toBe(201);
  return r.json.id as string;
}
const submitId = async (p: Person, number = `P${Math.floor(1_000_000 + Math.random() * 8_000_000)}`) =>
  p.call('POST', '/v1/me/verification/id', { paper: 'passport', number, selfieFileId: await photo(p, 'check'), idFileId: await photo(p, 'check') });
const queue = async (s: Awaited<ReturnType<typeof staffSession>>) => (await s.call('GET', '/v1/staff/queue')).json.items as Array<{ kind: string; id: string; what: string; subject: string; warnings: string[] }>;
const itemOf = async (s: Awaited<ReturnType<typeof staffSession>>, subject: string, what: string) => {
  const found = (await queue(s)).find((i) => i.subject === subject && i.what === what);
  expect(found, `no "${what}" item for ${subject}`).toBeTruthy();
  return found!;
};

describe('the staff login', () => {
  it('needs the name, the password AND the 6-digit code; a staff token is useless on the normal routes and the other way round', async () => {
    const account = await makeStaff(t);
    const ok = await staffLogin(t, account);
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ name: account.username, role: 'checker' });
    expect(ok.json.token.length).toBeGreaterThan(30);
    expect((await caller(t.app, ok.json.token)('GET', '/v1/staff/queue')).status).toBe(200);
    expect((await caller(t.app, ok.json.token)('GET', '/v1/me')).status).toBe(401); // not a normal login
    const person = await signUp(t);
    expect((await person.call('GET', '/v1/staff/queue')).status).toBe(401); // a normal login is not a staff login
    expect((await caller(t.app, null)('GET', '/v1/staff/queue')).status).toBe(401);
    expect((await caller(t.app, 'short')('GET', '/v1/staff/queue')).status).toBe(401);
  });

  it('answers every wrong try in the same way: no name, wrong password, wrong code, turned off', async () => {
    const account = await makeStaff(t);
    const off = await makeStaff(t);
    await t.deps.db.staff.users.setDisabled(off.id, new Date().toISOString());
    const tries = [
      await staffLogin(t, account, { username: 'nobody-here' }),
      await staffLogin(t, account, { password: 'the wrong password!!' }),
      await staffLogin(t, account, { code: '000000' }),
      await staffLogin(t, off),
    ];
    for (const r of tries) {
      expect(r.status).toBe(401);
      expect(r.json).toEqual(tries[0]!.json); // the same words: nobody can learn which names exist
    }
  });

  it('locks the account for 15 minutes after 5 wrong tries, even for the right password and code', async () => {
    const account = await makeStaff(t);
    for (let i = 0; i < 5; i += 1) expect((await staffLogin(t, account, { password: 'wrong wrong wrong wrong' })).status).toBe(401);
    expect((await staffLogin(t, account)).status).toBe(401); // locked
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
    expect((await staffLogin(t, account)).status).toBe(200); // the lock is over
  });

  it('accepts a code only once (a copied code is useless)', async () => {
    const account = await makeStaff(t);
    const code = await staffCode(account);
    expect((await staffLogin(t, account, { code })).status).toBe(200);
    expect((await staffLogin(t, account, { code })).status).toBe(401);
  });

  it('ends the session on log out, and writes the login in the log that only an admin can read', async () => {
    const checker = await staffSession(t, 'checker');
    const admin = await staffSession(t, 'admin');
    expect((await checker.call('POST', '/v1/staff/logout')).status).toBe(200);
    expect((await checker.call('GET', '/v1/staff/queue')).status).toBe(401);
    const second = await makeStaff(t);
    expect((await staffLogin(t, second)).status).toBe(200);
    expect((await caller(t.app, admin.token)('GET', '/v1/staff/audit')).json.items.some((e: { action: string; staff: string }) => e.action === 'login' && e.staff === second.username)).toBe(true);
    const other = await staffSession(t, 'checker');
    expect((await other.call('GET', '/v1/staff/audit')).status).toBe(403);
    expect((await other.call('GET', '/v1/staff/team')).status).toBe(403);
    const team = (await admin.call('GET', '/v1/staff/team')).json.items as Array<{ username: string; role: string }>;
    expect(team.some((m) => m.username === admin.account.username && m.role === 'admin')).toBe(true);
    expect(JSON.stringify(team)).not.toContain('passwordHash');
    expect(JSON.stringify(team)).not.toContain(admin.account.secret);
  });

  it('never keeps the password or the authenticator key in a readable form', async () => {
    const account = await makeStaff(t);
    const row = await t.deps.db.staff.users.byUsername(account.username);
    expect(row!.passwordHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(row)).not.toContain(account.password);
    expect(JSON.stringify(row)).not.toContain(account.secret);
  });
});

describe('level 2: the ID check', () => {
  it('puts a request in the list of the checkers and shows only the last 3 characters of the number', async () => {
    const p = await signUp(t, { name: 'Level Two A' });
    const r = await submitId(p, 'P1234567');
    expect(r.status).toBe(201);
    expect(r.json.id).toMatchObject({ status: 'pending', last3: '567', checkedAt: null });
    expect(JSON.stringify(r.json)).not.toContain('P1234567');
    const row = (await t.deps.db.verification.forUser(p.id))[0]!;
    expect(JSON.stringify(row)).not.toContain('P1234567'); // only a keyed hash and the last 3 are saved
    expect(row.numberHash).toMatch(/^[0-9a-f]{64}$/);
    const checker = await staffSession(t);
    const item = await itemOf(checker, 'Level Two A', 'id');
    expect(item.kind).toBe('verification');
    expect(item.warnings).toEqual([]);
    expect((await p.call('GET', '/v1/me/verification')).json.id.status).toBe('pending');
  });

  it('refuses a second request while one waits, the same photo twice, a photo that is not yours or not from the check box', async () => {
    const p = await signUp(t);
    const other = await signUp(t);
    const same = await photo(p, 'check');
    const body = (over: Record<string, unknown>) => ({ paper: 'passport', number: 'AB123456', selfieFileId: same, idFileId: same, ...over });
    expect((await p.call('POST', '/v1/me/verification/id', body({}))).status).toBe(422); // the same photo twice
    expect((await p.call('POST', '/v1/me/verification/id', body({ idFileId: await photo(other, 'check') }))).status).toBe(422); // someone else's photo
    expect((await p.call('POST', '/v1/me/verification/id', body({ idFileId: await photo(p, 'vault') }))).status).toBe(422); // a photo of the papers box
    expect((await p.call('POST', '/v1/me/verification/id', body({ idFileId: '00000000-0000-4000-8000-000000000000' }))).status).toBe(422);
    expect((await p.call('POST', '/v1/me/verification/id', body({ number: 'x' }))).status).toBe(400);
    expect((await submitId(p)).status).toBe(201);
    expect((await submitId(p)).status).toBe(409); // one at a time
    expect((await caller(t.app, null)('POST', '/v1/me/verification/id', body({}))).status).toBe(401);
  });

  it('lets a checker open the photos, with the name of the checker and the day drawn on them, and writes every look in the log', async () => {
    const p = await signUp(t, { name: 'Level Two B' });
    await submitId(p);
    const checker = await staffSession(t);
    const admin = await staffSession(t, 'admin');
    const item = await itemOf(checker, 'Level Two B', 'id');
    const detail = (await checker.call('GET', `/v1/staff/items/verification/${item.id}`)).json;
    expect(detail.files.map((f: { label: string }) => f.label)).toEqual(['selfie', 'id_paper']);
    expect(detail.last3).toHaveLength(3);
    expect(JSON.stringify(detail)).not.toMatch(/numberHash|selfieFileId/);
    const image = await t.app.inject({ method: 'GET', url: `/v1/staff/items/verification/${item.id}/files/${detail.files[0].id}`, headers: { authorization: `Bearer ${checker.token}` } });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
    expect(image.headers['cache-control']).toBe('no-store');
    expect((await sharp(image.rawPayload).metadata()).format).toBe('jpeg');
    // The same photo with no mark would be a bit different: the checker's copy has text drawn on it.
    const plain = await sharp(await makePaperPhoto()).jpeg().toBuffer();
    expect(image.rawPayload.equals(plain)).toBe(false);
    const log = (await admin.call('GET', '/v1/staff/audit')).json.items as Array<{ action: string; staff: string; subjectId: string }>;
    expect(log.filter((e) => e.subjectId === item.id && e.staff === checker.account.username).map((e) => e.action)).toEqual(expect.arrayContaining(['open', 'view_file']));
    // Not a file of this request: not found. Not logged in as staff: refused.
    const stranger = await photo(p, 'vault');
    expect((await t.app.inject({ method: 'GET', url: `/v1/staff/items/verification/${item.id}/files/${stranger}`, headers: { authorization: `Bearer ${checker.token}` } })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: `/v1/staff/items/verification/${item.id}/files/${detail.files[0].id}`, headers: { authorization: `Bearer ${p.token}` } })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: `/v1/staff/items/verification/${item.id}/files/${detail.files[0].id}` })).statusCode).toBe(401);
  });

  it('warns the checker when the same paper number is used on another account', async () => {
    const a = await signUp(t, { name: 'Same Number A' });
    const b = await signUp(t, { name: 'Same Number B' });
    await submitId(a, 'ZZ998877');
    await submitId(b, 'zz 998 877'); // spaces and capital letters do not hide it
    const checker = await staffSession(t);
    expect((await itemOf(checker, 'Same Number B', 'id')).warnings).toEqual(['same_number_elsewhere']);
    expect((await itemOf(checker, 'Same Number A', 'id')).warnings).toEqual(['same_number_elsewhere']);
  });

  it('gives the tick when a checker accepts, tells the person, and plans the removal of the photos in 30 days', async () => {
    const p = await signUp(t, { name: 'Level Two C' });
    await submitId(p);
    const row = (await t.deps.db.verification.forUser(p.id))[0]!;
    const checker = await staffSession(t);
    const item = await itemOf(checker, 'Level Two C', 'id');
    expect((await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve' })).status).toBe(200);
    const me = (await p.call('GET', '/v1/me')).json;
    expect(me.trust.map((x: { level: string }) => x.level)).toEqual(['phone', 'id']);
    const state = (await p.call('GET', '/v1/me/verification')).json;
    expect(state.id).toMatchObject({ status: 'approved', last3: row.last3 });
    expect(state.id.checkedAt).toBeTruthy();
    const note = (await p.call('GET', '/v1/notifications')).json.items.find((n: { type: string }) => n.type === 'check_result');
    expect(note).toMatchObject({ target: { type: 'verification' }, data: { status: 'approved', kind: 'id' } });
    const selfie = await t.deps.db.privateFiles.byId(row.selfieFileId!);
    const days = (Date.parse(selfie!.deleteAfter!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31);
    // The same request cannot be decided twice, and it leaves the list.
    expect((await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve' })).status).toBe(409);
    expect((await queue(checker)).some((i) => i.id === item.id)).toBe(false);
    expect((await checker.call('GET', `/v1/staff/items/verification/${item.id}`)).status).toBe(404); // a checker sees only what waits
    // Another request while the tick is good is not needed.
    expect((await submitId(p)).status).toBe(409);
  });

  it('needs a reason when a checker says no; the person reads it and may try again', async () => {
    const p = await signUp(t, { name: 'Level Two D' });
    await submitId(p);
    const checker = await staffSession(t);
    const item = await itemOf(checker, 'Level Two D', 'id');
    expect((await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'reject' })).status).toBe(422);
    expect((await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'reject', note: 'The photo of the paper is blurry. Please take it again.' })).status).toBe(200);
    const state = (await p.call('GET', '/v1/me/verification')).json;
    expect(state.id).toMatchObject({ status: 'rejected', note: 'The photo of the paper is blurry. Please take it again.' });
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toEqual(['phone']);
    expect((await submitId(p)).status).toBe(201);
    expect((await p.call('GET', '/v1/me/verification')).json.id.status).toBe('pending');
  });
});

describe('level 3: Work-ready', () => {
  const addDoc = (p: Person, body: Record<string, unknown>) => p.call('POST', '/v1/me/documents', body);

  async function withIdChecked(name: string) {
    const p = await signUp(t, { name });
    await submitId(p);
    const checker = await staffSession(t);
    const item = await itemOf(checker, name, 'id');
    await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve' });
    return { p, checker };
  }

  it('asks for the missing papers first and says which ones', async () => {
    const p = await signUp(t);
    const early = await p.call('POST', '/v1/me/verification/work-ready');
    expect(early.status).toBe(422);
    expect(early.json.error.details.missing).toEqual(expect.arrayContaining(['id', 'residence_permit', 'nif', 'niss']));
    expect((await p.call('GET', '/v1/me/verification')).json.workReadyProgress).toMatchObject({ done: 0, total: 4 });
    expect((await caller(t.app, null)('POST', '/v1/me/verification/work-ready')).status).toBe(401);
  });

  it('is accepted by a checker who reads the end date of the permit; then the papers count as checked', async () => {
    const { p, checker } = await withIdChecked('Level Three A');
    const permit = await addDoc(p, { kind: 'residence_permit', fileId: await photo(p, 'vault'), validUntil: day(400) });
    expect(permit.status).toBe(201);
    expect((await addDoc(p, { kind: 'nif', number: VALID_NIF })).status).toBe(201);
    expect((await addDoc(p, { kind: 'niss', number: VALID_NISS })).status).toBe(201);
    expect((await p.call('GET', '/v1/me/verification')).json.workReadyProgress).toMatchObject({ done: 4, total: 4 });
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(409); // waits already

    const item = await itemOf(checker, 'Level Three A', 'work_ready');
    const detail = (await checker.call('GET', `/v1/staff/items/verification/${item.id}`)).json;
    expect(detail.files.map((f: { label: string }) => f.label)).toEqual(['permit']);
    expect(detail.papers.map((x: { kind: string }) => x.kind).sort()).toEqual(['nif', 'niss', 'residence_permit']);
    expect(JSON.stringify(detail)).not.toContain(VALID_NIF); // the checker sees the last 3, not the number
    const decide = (body: Record<string, unknown>) => checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, body);
    expect((await decide({ decision: 'approve' })).status).toBe(422); // the last day is needed
    expect((await decide({ decision: 'approve', validUntil: day(-2) })).status).toBe(422); // already over
    expect((await decide({ decision: 'approve', validUntil: day(365 * 20) })).status).toBe(422); // too far
    const end = day(380);
    expect((await decide({ decision: 'approve', validUntil: end })).status).toBe(200);

    const state = (await p.call('GET', '/v1/me/verification')).json;
    expect(state.workReady).toMatchObject({ status: 'approved' });
    expect(state.workReady.expiresAt.startsWith(end)).toBe(true);
    expect(state.permitEndsSoon).toBe(false);
    const docs = (await p.call('GET', '/v1/me/documents')).json.items as Array<{ kind: string; status: string; validUntil: string | null }>;
    expect(docs.map((d) => d.status)).toEqual(expect.arrayContaining(['checked']));
    expect(docs.find((d) => d.kind === 'residence_permit')).toMatchObject({ status: 'checked', validUntil: end }); // the date the checker read
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toEqual(['phone', 'id', 'work_ready']);
  });

  it('takes the tick away when the permit runs out, even before the hourly clean-up ran', async () => {
    const { p, checker } = await withIdChecked('Level Three B');
    await addDoc(p, { kind: 'residence_permit', fileId: await photo(p, 'vault'), validUntil: day(10) });
    await addDoc(p, { kind: 'nif', number: VALID_NIF });
    await addDoc(p, { kind: 'niss', number: VALID_NISS });
    await p.call('POST', '/v1/me/verification/work-ready');
    const item = await itemOf(checker, 'Level Three B', 'work_ready');
    await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve', validUntil: day(10) });
    expect((await p.call('GET', '/v1/me/verification')).json.permitEndsSoon).toBe(true); // within 90 days: a reminder
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toContain('work_ready');
    // A login lasts one hour, so the clock is moved and the services are asked directly.
    const user = (await t.deps.db.users.byId(p.id))!;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 9 * 86_400_000 });
    expect((await trustTicks(t.deps.db, user, t.deps.config.features)).map((x) => x.level)).toContain('work_ready'); // day 9: still good
    vi.setSystemTime(Date.now() + 3 * 86_400_000);
    expect((await trustTicks(t.deps.db, user, t.deps.config.features)).map((x) => x.level)).toEqual(['phone', 'id']); // day 12: gone
    expect((await buildMyVerification(t.deps.db, user, false)).workReady.status).toBe('expired');
  });

  it('goes back to "needs a new check" when the person removes the permit', async () => {
    const { p, checker } = await withIdChecked('Level Three C');
    const permit = await addDoc(p, { kind: 'residence_permit', fileId: await photo(p, 'vault'), validUntil: day(300) });
    await addDoc(p, { kind: 'nif', number: VALID_NIF });
    await addDoc(p, { kind: 'niss', number: VALID_NISS });
    await p.call('POST', '/v1/me/verification/work-ready');
    const item = await itemOf(checker, 'Level Three C', 'work_ready');
    await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve', validUntil: day(300) });
    expect((await p.call('DELETE', `/v1/me/documents/${permit.json.id}`)).status).toBe(200);
    expect((await p.call('GET', '/v1/me/verification')).json.workReady.status).toBe('expired');
    expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).not.toContain('work_ready');
  });

  it('is refused by the checker when a paper was taken away after the request', async () => {
    const { p, checker } = await withIdChecked('Level Three D');
    await addDoc(p, { kind: 'residence_permit', fileId: await photo(p, 'vault'), validUntil: day(300) });
    const nif = await addDoc(p, { kind: 'nif', number: VALID_NIF });
    await addDoc(p, { kind: 'niss', number: VALID_NISS });
    await p.call('POST', '/v1/me/verification/work-ready');
    await p.call('DELETE', `/v1/me/documents/${nif.json.id}`);
    const item = await itemOf(checker, 'Level Three D', 'work_ready');
    expect(item.warnings).toEqual(['papers_missing']);
    expect((await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve', validUntil: day(300) })).status).toBe(422);
  });
});

describe('taking a tick back', () => {
  it('lets only an admin do it, blocks the account, closes the shared papers and keeps the note for the team only', async () => {
    const p = await signUp(t, { name: 'False Paper' });
    await submitId(p);
    const checker = await staffSession(t, 'checker');
    const admin = await staffSession(t, 'admin');
    const item = await itemOf(checker, 'False Paper', 'id');
    await checker.call('POST', `/v1/staff/items/verification/${item.id}/decision`, { decision: 'approve' });

    // A company the person shared papers with (the paper box is on in this test app).
    const owner = await signUp(t, { name: 'Owner False' });
    const company = (await owner.call('POST', '/v1/companies', { name: 'Revoke Farm Lda', city: 'Alentejo', about: 'Farm' })).json as { id: string };
    await t.deps.db.companies.setVerified(company.id, new Date().toISOString());
    const job = (await owner.call('POST', '/v1/jobs', { title: 'Picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
    await t.deps.db.checks.jobRequirements.put({ jobId: job.id, docs: JSON.stringify(['nif']), portuguese: null, updatedAt: new Date().toISOString() });
    expect((await p.call('PUT', '/v1/cv', { fullName: 'False Paper', phone: '+351 912 000 111', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Picking' })).status).toBe(200);
    expect((await p.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(201);
    expect((await p.call('POST', '/v1/me/documents', { kind: 'nif', number: VALID_NIF })).status).toBe(201);
    const asked = await owner.call('POST', '/v1/companies/mine/document-requests', { jobId: job.id, workerId: p.id, kinds: ['nif'] });
    expect(asked.status).toBe(201);
    expect((await p.call('POST', `/v1/me/document-requests/${asked.json.id}/allow`, { kinds: ['nif'], days: 30 })).status).toBe(200);
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items.length).toBe(1);

    expect((await checker.call('POST', `/v1/staff/items/verification/${item.id}/revoke`, { note: 'Paper is false (seen in the registry)' })).status).toBe(403);
    expect((await admin.call('POST', `/v1/staff/items/verification/${item.id}/revoke`, { note: 'x' })).status).toBe(400); // a real note is needed
    expect((await admin.call('POST', `/v1/staff/items/verification/${item.id}/revoke`, { note: 'Paper is false (seen in the registry)' })).status).toBe(200);

    expect((await p.call('GET', '/v1/me')).status).toBe(401); // blocked at once, with the login they already had
    expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]); // the shared papers are closed
    expect((await t.deps.db.users.byId(p.id))!.status).toBe('suspended');
    const row = await t.deps.db.verification.byId(item.id);
    expect(row).toMatchObject({ status: 'revoked', note: 'Paper is false (seen in the registry)' });
    expect((await admin.call('POST', `/v1/staff/items/verification/${item.id}/revoke`, { note: 'once more please' })).status).toBe(409); // already taken back
    expect((await admin.call('GET', '/v1/staff/audit')).json.items.some((e: { action: string; subjectId: string }) => e.action === 'revoke' && e.subjectId === item.id)).toBe(true);

    // A new login is refused too (after the short wait between two codes).
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 5 * 60_000 });
    const code = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { country: p.country, number: p.number } });
    expect(code.statusCode).toBe(200);
    const { challengeId, devCode } = code.json();
    const login = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { country: p.country, number: p.number, challengeId, code: devCode } });
    expect(login.statusCode).toBe(403);
    expect(login.json().error.code).toBe('account_suspended');
  });
});

describe('the verification routes need the switch and a login', () => {
  it('do not exist while the switches are off', async () => {
    const off = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true' });
    try {
      const p = await signUp(off);
      expect((await p.call('GET', '/v1/me/verification')).status).toBe(404);
      expect((await p.call('POST', '/v1/me/verification/id', {})).status).toBe(404);
      expect((await caller(off.app, null)('POST', '/v1/staff/login', { username: 'abc', password: 'x'.repeat(12), code: '123456' })).status).toBe(404);
      expect((await p.call('GET', '/v1/me')).json.trust.map((x: { level: string }) => x.level)).toEqual(['phone']);
    } finally {
      await off.close();
    }
  });

  it('answer 401 to a visitor who is not logged in', async () => {
    const anon = caller(t.app, null);
    for (const [method, url] of [['GET', '/v1/me/verification'], ['POST', '/v1/me/verification/id'], ['POST', '/v1/me/verification/work-ready']] as const) {
      expect((await anon(method, url, method === 'POST' ? {} : undefined)).status).toBe(401);
    }
    for (const [method, url] of [
      ['GET', '/v1/staff/queue'], ['POST', '/v1/staff/logout'], ['GET', '/v1/staff/audit'], ['GET', '/v1/staff/team'],
      ['GET', '/v1/staff/items/verification/00000000-0000-4000-8000-000000000000'],
      ['POST', '/v1/staff/items/verification/00000000-0000-4000-8000-000000000000/decision'],
      ['POST', '/v1/staff/items/verification/00000000-0000-4000-8000-000000000000/revoke'],
    ] as const) {
      expect((await anon(method, url, method === 'POST' ? {} : undefined)).status).toBe(401);
    }
  });
});
