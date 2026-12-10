import { isValidPtNiss, isValidPtTaxId } from '@banglarmokh/contracts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, makePaperPhoto, nextPtNumber, privateUpload, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ FEATURE_PRIVATE_DOCUMENTS: 'true', FEATURE_VERIFICATION: 'true', FEATURE_COMPANY_CHECKS: 'true', FEATURE_REFERENCES: 'true' });
});
afterAll(async () => {
  await t.close();
});

const VALID_NIF = String([...Array(1000).keys()].map((i) => 200_000_000 + i * 13).find((n) => isValidPtTaxId(String(n))));
const VALID_NISS = String([...Array(2000).keys()].map((i) => 12_345_678_000 + i).find((n) => isValidPtNiss(String(n))));
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function photo(p: Person, purpose: 'vault' | 'check'): Promise<string> {
  const r = await privateUpload(t, p, purpose, await makePaperPhoto());
  expect(r.status).toBe(201);
  return r.json.id as string;
}
const onDisk = (id: string) => existsSync(join(t.deps.config.privateDir, `${id}.bin`));

/** A person with a waiting ID check, two papers, a reference request and a paper shared with a company. */
async function fullPerson(name: string) {
  const p = await signUp(t, { name });
  const selfie = await photo(p, 'check');
  const idPhoto = await photo(p, 'check');
  expect((await p.call('POST', '/v1/me/verification/id', { paper: 'passport', number: 'ER123456', selfieFileId: selfie, idFileId: idPhoto })).status).toBe(201);
  const permitPhoto = await photo(p, 'vault');
  expect((await p.call('POST', '/v1/me/documents', { kind: 'residence_permit', fileId: permitPhoto, validUntil: day(300) })).status).toBe(201);
  expect((await p.call('POST', '/v1/me/documents', { kind: 'nif', number: VALID_NIF })).status).toBe(201);
  const unused = await photo(p, 'vault'); // a photo nobody attached
  const w = (await p.call('POST', '/v1/me/work-history', { title: 'Picker', employer: `Erase Farm ${name}`, city: '', startMonth: '2023-01', endMonth: null })).json;
  expect((await p.call('POST', '/v1/me/references', { workId: w.id, refereeName: 'Rui Alves', country: 'PT', number: nextPtNumber() })).status).toBe(201);

  const owner = await signUp(t, { name: `Owner ${name}` });
  const company = (await owner.call('POST', '/v1/companies', { name: `Share Farm ${name}`, city: 'Alentejo', about: 'Farm' })).json as { id: string };
  await t.deps.db.companies.setVerified(company.id, new Date().toISOString());
  const job = (await owner.call('POST', '/v1/jobs', { title: 'Picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' })).json as { id: string };
  await t.deps.db.checks.jobRequirements.put({ jobId: job.id, docs: JSON.stringify(['nif']), portuguese: null, updatedAt: new Date().toISOString() });
  expect((await p.call('PUT', '/v1/cv', { fullName: name, phone: '+351 912 000 111', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Picking' })).status).toBe(200);
  expect((await p.call('POST', `/v1/jobs/${job.id}/apply`, {})).status).toBe(201);
  const asked = await owner.call('POST', '/v1/companies/mine/document-requests', { jobId: job.id, workerId: p.id, kinds: ['nif'] });
  expect(asked.status).toBe(201);
  expect((await p.call('POST', `/v1/me/document-requests/${asked.json.id}/allow`, { kinds: ['nif'], days: 30 })).status).toBe(200);
  expect((await owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toHaveLength(1);
  return { p, owner, files: [selfie, idPhoto, permitPhoto, unused] };
}

describe('closing an account (the right to erasure)', () => {
  it('erases the papers, the checks, the reference requests and the locked photos, and closes what a company could see', async () => {
    const a = await fullPerson('Erase A');
    for (const id of a.files) expect(onDisk(id)).toBe(true);
    expect((await a.p.call('DELETE', '/v1/me')).status).toBe(200);

    expect(await t.deps.db.papers.documents.list(a.p.id)).toEqual([]);
    expect(await t.deps.db.verification.ofLevel(a.p.id, 'id')).toEqual([]);
    expect(await t.deps.db.checks.references.listOf(a.p.id)).toEqual([]);
    expect(await t.deps.db.privateFiles.allOf(a.p.id)).toEqual([]);
    for (const id of a.files) {
      expect(await t.deps.db.privateFiles.byId(id)).toBeUndefined();
      expect(onDisk(id)).toBe(false);
    }
    expect((await a.owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toEqual([]);
    // The person cannot come back with the old login.
    expect((await a.p.call('GET', '/v1/me')).status).toBe(401);
  });

  it('does not touch anybody else', async () => {
    const a = await fullPerson('Erase B');
    const b = await fullPerson('Erase C');
    expect((await a.p.call('DELETE', '/v1/me')).status).toBe(200);
    expect(await t.deps.db.papers.documents.list(b.p.id)).toHaveLength(2);
    expect(await t.deps.db.verification.ofLevel(b.p.id, 'id')).toHaveLength(1);
    expect(await t.deps.db.checks.references.listOf(b.p.id)).toHaveLength(1);
    for (const id of b.files) {
      expect(await t.deps.db.privateFiles.byId(id)).toBeTruthy();
      expect(onDisk(id)).toBe(true);
    }
    expect((await b.owner.call('GET', '/v1/companies/mine/shared-papers')).json.items).toHaveLength(1);
  });

  it('erases the locked photos of a company owner too (tax papers, selfie of the contact person)', async () => {
    const owner = await signUp(t, { name: 'Erase Owner' });
    const nipc = String([...Array(4000).keys()].map((i) => 700_000_000 + i * 7).find((n) => isValidPtTaxId(String(n))));
    expect((await owner.call('POST', '/v1/companies', { name: 'Erase Owner Farm Lda', city: 'Alentejo', about: 'A farm', nipc })).status).toBe(201);
    const paper = await photo(owner, 'check');
    expect((await owner.call('POST', '/v1/companies/mine/checks', { kind: 'tax', fileId: paper, validUntil: day(300) })).status).toBe(201);
    expect(onDisk(paper)).toBe(true);
    expect((await owner.call('DELETE', '/v1/me')).status).toBe(200);
    expect(await t.deps.db.privateFiles.byId(paper)).toBeUndefined();
    expect(onDisk(paper)).toBe(false);
    expect(await t.deps.db.companies.byOwner(owner.id)).toBeUndefined();
  });
});
