import { isValidPtNiss, isValidPtTaxId } from '@banglarmokh/contracts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { maintenanceSummary, runTrustMaintenance } from '../src/modules/trust/maintenance.js';
import { createTestApp, makePaperPhoto, nextPtNumber, privateUpload, signUp, staffSession, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true', FEATURE_VERIFICATION: 'true', FEATURE_COMPANY_CHECKS: 'true', FEATURE_REFERENCES: 'true' });
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  vi.useRealTimers();
});

const DAY = 86_400_000;
const VALID_NIF = String([...Array(1000).keys()].map((i) => 200_000_000 + i * 13).find((n) => isValidPtTaxId(String(n))));
const VALID_NISS = String([...Array(2000).keys()].map((i) => 12_345_678_000 + i).find((n) => isValidPtNiss(String(n))));
const taxIds = [...Array(4000).keys()].map((i) => String(600_000_000 + i * 7)).filter((n) => isValidPtTaxId(n));
let taxIdCounter = 0;
const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const later = (days: number) => new Date(Date.now() + days * DAY);
type Staff = Awaited<ReturnType<typeof staffSession>>;

async function photo(p: Person, purpose: 'vault' | 'check'): Promise<string> {
  const r = await privateUpload(t, p, purpose, await makePaperPhoto());
  expect(r.status).toBe(201);
  return r.json.id as string;
}
const queue = async (s: Staff) => (await s.call('GET', '/v1/staff/queue')).json.items as Array<{ kind: string; id: string; what: string; subject: string }>;
async function itemOf(s: Staff, subject: string, what: string) {
  const found = (await queue(s)).find((i) => i.subject === subject && i.what === what);
  expect(found, `no "${what}" item for ${subject}`).toBeTruthy();
  return found!;
}
const decide = (s: Staff, item: { kind: string; id: string }, payload: Record<string, unknown>) => s.call('POST', `/v1/staff/items/${item.kind}/${item.id}/decision`, payload);
/** What the person was told, newest first, without going through a login (a login lasts only one hour). */
async function notices(userId: string) {
  const rows = await t.deps.db.notifications.list(userId, { limit: 50 });
  return rows.map((r) => ({ type: r.type, targetType: r.targetType, data: JSON.parse(r.data) as Record<string, unknown> }));
}
const checkNotices = async (userId: string) => (await notices(userId)).filter((n) => n.type === 'check_result');
const mineChecks = async (p: Person) => (await p.call('GET', '/v1/me/verification')).json;

/** A person with the ID tick and a Work-ready tick that ends in `permitDays` days. */
async function workReady(name: string, permitDays: number) {
  const p = await signUp(t, { name });
  const checker = await staffSession(t, 'checker');
  expect((await p.call('POST', '/v1/me/verification/id', { paper: 'passport', number: `P${Math.floor(1_000_000 + Math.random() * 8_000_000)}`, selfieFileId: await photo(p, 'check'), idFileId: await photo(p, 'check') })).status).toBe(201);
  expect((await decide(checker, await itemOf(checker, name, 'id'), { decision: 'approve' })).status).toBe(200);
  const permit = await p.call('POST', '/v1/me/documents', { kind: 'residence_permit', fileId: await photo(p, 'vault'), validUntil: day(permitDays) });
  expect(permit.status).toBe(201);
  expect((await p.call('POST', '/v1/me/documents', { kind: 'nif', number: VALID_NIF })).status).toBe(201);
  expect((await p.call('POST', '/v1/me/documents', { kind: 'niss', number: VALID_NISS })).status).toBe(201);
  expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);
  expect((await decide(checker, await itemOf(checker, name, 'work_ready'), { decision: 'approve', validUntil: day(permitDays) })).status).toBe(200);
  return { p, checker, permitId: permit.json.id as string };
}
const levels = async (p: Person) => ((await p.call('GET', '/v1/me')).json.trust as Array<{ level: string }>).map((x) => x.level);

describe('renewing the Work-ready tick before the permit ends', () => {
  it('is not possible while the tick has a long time left, and the permit cannot be swapped without a reason', async () => {
    const { p, permitId } = await workReady('Renew Far Away', 400);
    expect((await p.call('POST', '/v1/me/verification/work-ready')).json.error.code).toBe('already_checked');
    expect((await mineChecks(p)).permitEndsSoon).toBe(false);
    // The permit may still be replaced (for example a new photo), but a paper without an end date cannot be renewed.
    const nif = (await p.call('GET', '/v1/me/documents')).json.items.find((d: { kind: string }) => d.kind === 'nif');
    expect((await p.call('POST', `/v1/me/documents/${nif.id}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(500) })).json.error.code).toBe('cannot_renew');
    expect((await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(-1) })).json.error.code).toBe('bad_date');
    const other = await signUp(t);
    expect((await other.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(other, 'vault'), validUntil: day(500) })).status).toBe(404); // not their paper
    const stranger = await photo(other, 'check'); // the wrong box
    expect((await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: stranger, validUntil: day(500) })).json.error.code).toBe('bad_file');
  });

  it('keeps the tick while the new permit waits, then takes the new end date; the old photo is deleted', async () => {
    const { p, checker, permitId } = await workReady('Renew Soon', 60);
    const before = (await mineChecks(p)).workReady;
    expect((await mineChecks(p)).permitEndsSoon).toBe(true);
    expect(before).toMatchObject({ status: 'approved', renewing: false });

    // 1. The new permit replaces the old one in the papers box (the old photo is deleted for good).
    const oldFile = (await t.deps.db.papers.documents.ofUser(permitId, p.id))!.fileId!;
    const renewed = await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(500) });
    expect(renewed.status).toBe(200);
    expect(renewed.json).toMatchObject({ id: permitId, kind: 'residence_permit', status: 'added', validUntil: day(500), checkedAt: null, hasFile: true });
    expect(await t.deps.db.privateFiles.byId(oldFile)).toBeUndefined();
    expect(existsSync(join(t.deps.config.privateDir, `${oldFile}.bin`))).toBe(false);
    expect(await levels(p)).toContain('work_ready'); // nothing was lost

    // 2. The new check can be sent in the last 90 days. The tick stays and says "renewing".
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);
    const waiting = await mineChecks(p);
    expect(waiting.workReady).toMatchObject({ status: 'approved', renewing: true, expiresAt: before.expiresAt });
    expect(await levels(p)).toContain('work_ready');
    expect((await p.call('POST', '/v1/me/verification/work-ready')).json.error.code).toBe('already_pending');
    // While a checker may be looking, the papers cannot change under their eyes.
    expect((await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(600) })).json.error.code).toBe('check_pending');

    // 3. The checker accepts the new end date: it takes the place of the old tick.
    const item = await itemOf(checker, 'Renew Soon', 'work_ready');
    expect((await decide(checker, item, { decision: 'approve', validUntil: day(500) })).status).toBe(200);
    const done = await mineChecks(p);
    expect(done.workReady).toMatchObject({ status: 'approved', renewing: false });
    expect(done.workReady.expiresAt.startsWith(day(500))).toBe(true);
    expect(done.permitEndsSoon).toBe(false);
    expect(await t.deps.db.verification.ofLevel(p.id, 'work_ready')).toHaveLength(1);
    expect((await t.deps.db.papers.documents.ofUser(permitId, p.id))!.status).toBe('checked');
    expect((await checkNotices(p.id)).filter((n) => n.data.status === 'approved' && n.data.kind === 'work_ready')).toHaveLength(2);
  });

  it('keeps the old tick when the new request is refused, and the person may send it again', async () => {
    const { p, checker, permitId } = await workReady('Renew Refused', 50);
    await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(450) });
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);
    const item = await itemOf(checker, 'Renew Refused', 'work_ready');
    expect((await decide(checker, item, { decision: 'reject', note: 'The photo of the permit is cut. Please take it again.' })).status).toBe(200);
    const state = await mineChecks(p);
    expect(state.workReady).toMatchObject({ status: 'approved', renewing: false });
    expect(await levels(p)).toContain('work_ready');
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201); // try again; the refused row is cleaned away
    expect(await t.deps.db.verification.ofLevel(p.id, 'work_ready')).toHaveLength(2); // the good one and the new request
  });

  it('closes a waiting renewal when the ID check is taken back, so nobody can accept it by mistake', async () => {
    const { p, checker, permitId } = await workReady('Renew Revoked', 40);
    await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(440) });
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);
    const waiting = await itemOf(checker, 'Renew Revoked', 'work_ready');
    const row = (await t.deps.db.verification.get(p.id, 'id'))!;
    const admin = await staffSession(t, 'admin');
    expect((await admin.call('POST', `/v1/staff/items/verification/${row.id}/revoke`, { note: 'The passport is false (seen in the registry)' })).status).toBe(200);
    expect((await queue(checker)).some((i) => i.id === waiting.id)).toBe(false);
    expect((await decide(checker, waiting, { decision: 'approve', validUntil: day(440) })).status).toBe(409);
    const rows = await t.deps.db.verification.ofLevel(p.id, 'work_ready');
    expect(rows.map((r) => r.status).sort()).toEqual(['rejected', 'revoked']);
  });
});

describe('the hourly clean-up of ticks, papers and reminders', () => {
  it('closes a tick that has run out, once, and tells the person', async () => {
    const { p } = await workReady('Runs Out', 20);
    const run = await runTrustMaintenance(t.deps, { now: later(21) });
    expect(run.failedSteps).toEqual([]);
    expect(run.ticksExpired).toBeGreaterThanOrEqual(1);
    expect((await t.deps.db.verification.ofLevel(p.id, 'work_ready'))[0]!.status).toBe('expired');
    const told = (await checkNotices(p.id)).filter((n) => n.data.status === 'expired');
    expect(told).toEqual([{ type: 'check_result', targetType: 'verification', data: { status: 'expired', kind: 'work_ready' } }]);
    // A second run finds nothing new and tells nobody twice.
    expect((await runTrustMaintenance(t.deps, { now: later(21) })).ticksExpired).toBe(0);
    expect((await checkNotices(p.id)).filter((n) => n.data.status === 'expired')).toHaveLength(1);
  });

  it('says nothing about a tick that ran out when the new permit is already waiting for a checker', async () => {
    const { p, permitId } = await workReady('Runs Out Renewing', 30);
    await p.call('POST', `/v1/me/documents/${permitId}/renew`, { fileId: await photo(p, 'vault'), validUntil: day(500) });
    expect((await p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);
    await runTrustMaintenance(t.deps, { now: later(31) });
    expect((await checkNotices(p.id)).filter((n) => n.data.status === 'expired')).toEqual([]);
    expect((await t.deps.db.verification.get(p.id, 'work_ready', later(31).toISOString()))!.status).toBe('pending');
  });

  it('closes papers whose last day has passed', async () => {
    const { p } = await workReady('Paper Runs Out', 15);
    const run = await runTrustMaintenance(t.deps, { now: later(17) });
    expect(run.papersExpired).toBeGreaterThanOrEqual(1);
    const permit = (await t.deps.db.papers.documents.list(p.id)).find((d) => d.kind === 'residence_permit')!;
    expect(permit.status).toBe('expired');
  });

  it('sends the "your permit ends soon" message once, with the days left, and not to a person whose new permit is already waiting', async () => {
    const soon = await workReady('Reminder Soon', 60);
    const far = await workReady('Reminder Far', 300);
    const renewing = await workReady('Reminder Renewing', 70);
    await renewing.p.call('POST', `/v1/me/documents/${renewing.permitId}/renew`, { fileId: await photo(renewing.p, 'vault'), validUntil: day(500) });
    expect((await renewing.p.call('POST', '/v1/me/verification/work-ready')).status).toBe(201);

    const first = await runTrustMaintenance(t.deps);
    expect(first.reminders).toBeGreaterThanOrEqual(1);
    const got = (await notices(soon.p.id)).filter((n) => n.type === 'permit_ending');
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ targetType: 'verification' });
    expect(got[0]!.data.count).toBeGreaterThanOrEqual(60);
    expect(got[0]!.data.count).toBeLessThanOrEqual(62);
    expect((await notices(far.p.id)).filter((n) => n.type === 'permit_ending')).toEqual([]);
    expect((await notices(renewing.p.id)).filter((n) => n.type === 'permit_ending')).toEqual([]);

    await runTrustMaintenance(t.deps);
    expect((await notices(soon.p.id)).filter((n) => n.type === 'permit_ending')).toHaveLength(1); // once only
  });

  it('turns open reference links that ended into "expired"', async () => {
    const p = await signUp(t);
    const w = (await p.call('POST', '/v1/me/work-history', { title: 'Picker', employer: 'Clean Farm Lda', city: '', startMonth: '2023-01', endMonth: null })).json;
    expect((await p.call('POST', '/v1/me/references', { workId: w.id, refereeName: 'Rui Alves', country: 'PT', number: nextPtNumber() })).status).toBe(201);
    expect((await runTrustMaintenance(t.deps, { now: later(10) })).referencesExpired).toBe(0);
    expect((await runTrustMaintenance(t.deps, { now: later(15) })).referencesExpired).toBeGreaterThanOrEqual(1);
    expect((await t.deps.db.checks.references.listOf(p.id))[0]!.status).toBe('expired');
  });
});

describe('the hourly clean-up of private photos', () => {
  it('deletes the photos of a finished check after 30 days (the file and the record), and keeps the papers box', async () => {
    const { p } = await workReady('Photos Go', 400);
    const idRow = (await t.deps.db.verification.get(p.id, 'id'))!;
    const checkPhotos = [idRow.selfieFileId!, idRow.idFileId!];
    const permitPhoto = (await t.deps.db.papers.documents.list(p.id)).find((d) => d.kind === 'residence_permit')!.fileId!;
    for (const id of checkPhotos) expect(existsSync(join(t.deps.config.privateDir, `${id}.bin`))).toBe(true);

    const early = await runTrustMaintenance(t.deps, { now: later(20) });
    expect(early.failedSteps).toEqual([]);
    for (const id of checkPhotos) expect(await t.deps.db.privateFiles.byId(id)).toBeTruthy(); // not yet

    const run = await runTrustMaintenance(t.deps, { now: later(31) });
    expect(run.filesDeleted).toBeGreaterThanOrEqual(2);
    for (const id of checkPhotos) {
      expect(await t.deps.db.privateFiles.byId(id)).toBeUndefined();
      expect(existsSync(join(t.deps.config.privateDir, `${id}.bin`))).toBe(false);
    }
    expect(await t.deps.db.privateFiles.byId(permitPhoto)).toBeTruthy(); // a paper of the box has no end day
    expect(existsSync(join(t.deps.config.privateDir, `${permitPhoto}.bin`))).toBe(true);
    // The result of the check stays.
    expect((await t.deps.db.verification.get(p.id, 'id'))!.status).toBe('approved');
  });

  it('deletes a photo that nobody used after a day, and never one that is attached or one that is new', async () => {
    const p = await signUp(t);
    const unused = await photo(p, 'vault');
    const used = await photo(p, 'vault');
    expect((await p.call('POST', '/v1/me/documents', { kind: 'passport', fileId: used, validUntil: null })).status).toBe(201);
    const fresh = await runTrustMaintenance(t.deps, { now: later(0.5) });
    expect(fresh.unusedFilesDeleted).toBe(0);
    expect(await t.deps.db.privateFiles.byId(unused)).toBeTruthy();
    const run = await runTrustMaintenance(t.deps, { now: later(2) });
    expect(run.unusedFilesDeleted).toBeGreaterThanOrEqual(1);
    expect(await t.deps.db.privateFiles.byId(unused)).toBeUndefined();
    expect(existsSync(join(t.deps.config.privateDir, `${unused}.bin`))).toBe(false);
    expect(await t.deps.db.privateFiles.byId(used)).toBeTruthy();
    expect(existsSync(join(t.deps.config.privateDir, `${used}.bin`))).toBe(true);
  });

  it('keeps going when one file cannot be deleted, counts it, and tries it again in the next run', async () => {
    const p = await signUp(t);
    const stuck = await photo(p, 'vault');
    const realRemove = t.deps.vault.remove.bind(t.deps.vault);
    const errors: string[] = [];
    t.deps.vault.remove = async (id: string) => {
      if (id === stuck) throw new Error('disk is full');
      return realRemove(id);
    };
    try {
      const run = await runTrustMaintenance(t.deps, { now: later(2), onError: (step) => errors.push(step) });
      expect(run.filesFailed).toBeGreaterThanOrEqual(1);
      expect(errors).toContain('file');
      expect(run.failedSteps).toEqual([]); // the other steps and the other files were not stopped
    } finally {
      t.deps.vault.remove = realRemove;
    }
  });
});

describe('the hourly clean-up of company checks', () => {
  const ALL = ['nipc', 'registry', 'tax', 'social_security', 'contact_person'];
  async function verifiedCompany(name: string) {
    const owner = await signUp(t, { name: `Owner of ${name}` });
    const created = await owner.call('POST', '/v1/companies', { name, city: 'Alentejo', about: 'A farm', nipc: taxIds[taxIdCounter++]! });
    expect(created.status).toBe(201);
    const checker = await staffSession(t, 'checker');
    for (const kind of ALL) {
      const payload: Record<string, unknown> =
        kind === 'registry' ? { kind, code: '4821-5530-9917' }
        : kind === 'tax' || kind === 'social_security' ? { kind, fileId: await photo(owner, 'check'), validUntil: day(600) }
        : kind === 'contact_person' ? { kind, selfieFileId: await photo(owner, 'check'), idFileId: await photo(owner, 'check') }
        : { kind };
      expect((await owner.call('POST', '/v1/companies/mine/checks', payload)).status).toBe(201);
      expect((await decide(checker, await itemOf(checker, name, kind), { decision: 'approve' })).status).toBe(200);
    }
    const checks = async () => (await owner.call('GET', '/v1/companies/mine/checks')).json as { verified: boolean; items: Array<{ kind: string; status: string; expiresAt: string | null }> };
    expect((await checks()).verified).toBe(true);
    return { owner, id: created.json.id as string, checker, checks };
  }

  it('takes the "Verified" mark away in the same run when a check has run out, closes the shared papers and tells the owner', async () => {
    const f = await verifiedCompany('Runs Out Farm Lda');
    const registry = (await f.checks()).items.find((i) => i.kind === 'registry')!;
    const run = await runTrustMaintenance(t.deps, { now: new Date(Date.parse(registry.expiresAt!) + 60_000) });
    expect(run.failedSteps).toEqual([]);
    expect(run.companyChecksExpired).toBeGreaterThanOrEqual(1);
    expect(run.companiesRechecked).toBeGreaterThanOrEqual(1);
    const after = await f.checks();
    expect(after.verified).toBe(false);
    expect(after.items.find((i) => i.kind === 'registry')!.status).toBe('expired');
    expect((await t.deps.db.companies.byId(f.id))!.verifiedAt).toBeNull();
    const owner = (await t.deps.db.companies.byId(f.id))!.ownerId;
    expect((await checkNotices(owner)).filter((n) => n.data.status === 'expired' && n.data.kind === 'registry')).toEqual([{ type: 'check_result', targetType: 'company_check', data: { status: 'expired', kind: 'registry' } }]);
  });

  it('reminds the owner once, 14 days before a check ends', async () => {
    const f = await verifiedCompany('Reminder Farm Lda');
    const registry = (await f.checks()).items.find((i) => i.kind === 'registry')!;
    const end = Date.parse(registry.expiresAt!);
    expect((await runTrustMaintenance(t.deps, { now: new Date(end - 30 * DAY) })).reminders).toBe(0); // too early
    const run = await runTrustMaintenance(t.deps, { now: new Date(end - 10 * DAY) });
    expect(run.reminders).toBeGreaterThanOrEqual(1);
    const owner = (await t.deps.db.companies.byId(f.id))!.ownerId;
    expect((await checkNotices(owner)).filter((n) => n.data.status === 'ending')).toEqual([{ type: 'check_result', targetType: 'company_check', data: { status: 'ending', kind: 'registry' } }]);
    await runTrustMaintenance(t.deps, { now: new Date(end - 9 * DAY) });
    expect((await checkNotices(owner)).filter((n) => n.data.status === 'ending')).toHaveLength(1); // once only
  });
});

describe('the run as a whole', () => {
  it('removes old sessions of the team', async () => {
    const s = await staffSession(t, 'checker');
    const run = await runTrustMaintenance(t.deps, { now: later(2) }); // a team session lasts 8 hours
    expect(run.sessionsRemoved).toBeGreaterThanOrEqual(1);
    expect((await s.call('GET', '/v1/staff/queue')).status).toBe(401); // its row is gone
    expect((await (await staffSession(t, 'checker')).call('GET', '/v1/staff/queue')).status).toBe(200); // a new login works
  });

  it('lets one step fail without stopping the others, and reports only its name', async () => {
    const real = t.deps.db.staff.sessions.purgeExpired;
    t.deps.db.staff.sessions.purgeExpired = async () => {
      throw new Error('secret detail: +351912345678');
    };
    const seen: string[] = [];
    try {
      const run = await runTrustMaintenance(t.deps, { now: later(1), onError: (step) => seen.push(step) });
      expect(run.failedSteps).toEqual(['sessions']);
      expect(seen).toEqual(['sessions']);
      expect(JSON.stringify(maintenanceSummary(run))).not.toContain('912345678');
    } finally {
      t.deps.db.staff.sessions.purgeExpired = real;
    }
  });

  it('prints counts only (the line for the log and for the command)', async () => {
    const run = await runTrustMaintenance(t.deps);
    const line = maintenanceSummary(run);
    expect(Object.keys(line).sort()).toEqual([
      'companiesRechecked', 'companyChecksExpired', 'failedSteps', 'filesDeleted', 'filesFailed', 'papersExpired', 'referencesExpired', 'reminders', 'sessionsRemoved', 'ticksExpired', 'unusedFilesDeleted',
    ]);
    for (const [key, value] of Object.entries(line)) expect(key === 'failedSteps' ? typeof value === 'string' : typeof value === 'number').toBe(true);
  });

  it('does nothing and fails nothing while every switch is off', async () => {
    const off = await createTestApp();
    try {
      const run = await runTrustMaintenance(off.deps, { now: later(400) });
      expect(run).toMatchObject({ ticksExpired: 0, papersExpired: 0, companyChecksExpired: 0, referencesExpired: 0, filesDeleted: 0, unusedFilesDeleted: 0, reminders: 0, failedSteps: [] });
    } finally {
      await off.close();
    }
  });
});
