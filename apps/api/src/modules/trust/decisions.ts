import {
  trustLimits,
  type CompanyCheckKind,
  type DocumentKind,
  type StaffDecisionBody,
  type StaffDetail,
  type StaffItemKind,
  type StaffRevokeBody,
} from '@banglarmokh/contracts';
import type { CompanyCheckRow, Repos, VerificationRow } from '../../db/index.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import type { Deps } from '../../types.js';
import { notify } from '../notifications/service.js';
import { DAY_SEC, dayOf, endOfDay } from './common.js';
import { checkEnd, refreshCompany } from './company-state.js';
import { levelStateOf, workReadyGaps } from './verification.js';

/**
 * What the people of the team can do, and the rules for each action. The routes (staff.ts) only check who is calling.
 * Least access: a checker sees only requests that wait for a decision. Taking a tick back and reviewing a suspension are for admins.
 */

export interface StaffInfo {
  sessionId: string;
  staffId: string;
  username: string;
  role: 'checker' | 'admin';
}

const FIFTEEN_YEARS_SEC = 15 * 365 * DAY_SEC;

async function audit(db: Repos, staff: StaffInfo, action: string, subjectType: string, subjectId: string): Promise<void> {
  await db.staff.audit.insert({ id: newId(), staffId: staff.staffId, action, subjectType, subjectId, createdAt: nowIso() });
}

/** One file of an item, with a fixed label. Only these files can be opened from the staff screen. */
interface ItemFile {
  id: string;
  label: string;
}

/* ---------- the list ---------- */

export interface QueueItem {
  kind: StaffItemKind;
  id: string;
  what: string;
  subject: string;
  submittedAt: string;
  warnings: string[];
}

export async function queueOf(deps: Deps, staff: StaffInfo): Promise<QueueItem[]> {
  const { db } = deps;
  const now = nowIso();
  const items: QueueItem[] = [];
  if (deps.config.features.verification) {
    for (const v of await db.verification.queue(100)) {
      const warnings: string[] = [];
      if (v.level === 'id' && v.numberHash && (await db.verification.sameNumberElsewhere(v.numberHash, v.userId)) > 0) warnings.push('same_number_elsewhere');
      if (v.level === 'work_ready' && (await workReadyGaps(db, v.userId, now)).length > 0) warnings.push('papers_missing');
      items.push({ kind: 'verification', id: v.id, what: v.level, subject: v.userName, submittedAt: v.submittedAt, warnings });
    }
  }
  if (deps.config.features.companyChecks) {
    for (const k of await db.checks.companyChecks.queue(100)) {
      const warnings: string[] = [];
      if (k.kind === 'nipc') {
        const company = await db.companies.byId(k.companyId);
        if (company?.nipc && (await db.companies.sameNipcElsewhere(company.nipc, company.id)) > 0) warnings.push('same_number_elsewhere');
      }
      items.push({ kind: 'company_check', id: k.id, what: k.kind, subject: k.companyName, submittedAt: k.submittedAt, warnings });
    }
    if (staff.role === 'admin') {
      for (const c of await db.companies.suspended(100)) {
        const open = await db.reports.countOpen('company', c.id, 'fee');
        if (open > 0) items.push({ kind: 'suspension', id: c.id, what: 'suspension', subject: c.name, submittedAt: c.suspendedAt!, warnings: ['fee_reports'] });
      }
    }
  }
  return items.sort((a, b) => (a.submittedAt < b.submittedAt ? -1 : a.submittedAt > b.submittedAt ? 1 : a.id < b.id ? -1 : 1));
}

/* ---------- one item ---------- */

interface Resolved {
  detail: StaffDetail;
  /** Where each file lives (the owner of the file, to read the locked copy). */
  fileIds: Set<string>;
}

async function resolve(deps: Deps, staff: StaffInfo, kind: StaffItemKind, id: string): Promise<Resolved> {
  const { db, vault } = deps;
  const now = nowIso();
  const base = { kind, id, accessCode: null as string | null, reference: null as string | null, last3: null as string | null, warnings: [] as string[], files: [] as ItemFile[], papers: [] as StaffDetail['papers'] };

  if (kind === 'verification') {
    if (!deps.config.features.verification) throw notFound('Item not found');
    const row = await db.verification.byId(id);
    if (!row) throw notFound('Item not found');
    // A checker sees only what waits for a decision. An admin can also open a decided one (the files are gone after 30 days).
    if (row.status !== 'pending' && staff.role !== 'admin') throw notFound('Item not found');
    const user = await db.users.byId(row.userId);
    if (!user) throw notFound('Item not found');
    const files: ItemFile[] = [];
    const papers: StaffDetail['papers'] = [];
    const warnings: string[] = [];
    if (row.level === 'id') {
      if (row.selfieFileId && (await db.privateFiles.byId(row.selfieFileId))) files.push({ id: row.selfieFileId, label: 'selfie' });
      if (row.idFileId && (await db.privateFiles.byId(row.idFileId))) files.push({ id: row.idFileId, label: 'id_paper' });
      if (row.numberHash && (await db.verification.sameNumberElsewhere(row.numberHash, row.userId)) > 0) warnings.push('same_number_elsewhere');
    } else {
      const docs = await db.papers.documents.list(row.userId);
      for (const kindOf of ['residence_permit', 'nif', 'niss'] as const) {
        const d = docs.find((x) => x.kind === kindOf);
        if (!d) continue;
        papers.push({ kind: kindOf as DocumentKind, last3: d.last3, validUntil: d.validUntil, fileId: d.fileId });
        if (kindOf === 'residence_permit' && d.fileId && (await db.privateFiles.byId(d.fileId))) files.push({ id: d.fileId, label: 'permit' });
      }
      if ((await workReadyGaps(db, row.userId, now)).length > 0) warnings.push('papers_missing');
    }
    const detail: StaffDetail = {
      ...base,
      what: row.level,
      subject: { id: user.id, name: user.name },
      status: levelStateOf(row, now).status,
      last3: row.last3,
      reference: row.paper,
      warnings,
      files,
      papers,
      submittedAt: row.submittedAt,
    };
    return { detail, fileIds: new Set(files.map((f) => f.id)) };
  }

  if (kind === 'company_check') {
    if (!deps.config.features.companyChecks) throw notFound('Item not found');
    const row = await db.checks.companyChecks.byId(id);
    if (!row) throw notFound('Item not found');
    if (row.status !== 'pending' && staff.role !== 'admin') throw notFound('Item not found');
    const company = await db.companies.byId(row.companyId);
    if (!company) throw notFound('Item not found');
    const files: ItemFile[] = [];
    const add = async (fileId: string | null, label: string): Promise<void> => {
      if (fileId && (await db.privateFiles.byId(fileId))) files.push({ id: fileId, label });
    };
    if (row.kind === 'tax' || row.kind === 'social_security') await add(row.fileId, row.kind);
    if (row.kind === 'contact_person') {
      await add(row.selfieFileId, 'selfie');
      await add(row.idFileId, 'id_paper');
    }
    const warnings: string[] = [];
    if (row.kind === 'nipc' && company.nipc && (await db.companies.sameNipcElsewhere(company.nipc, company.id)) > 0) warnings.push('same_number_elsewhere');
    // The tax number and the licence number are public facts the checker must compare with the official lists.
    const reference = row.kind === 'nipc' ? company.nipc : row.kind === 'licence' ? row.licenceNo : row.kind === 'tax' || row.kind === 'social_security' ? row.validUntil : null;
    const accessCode = row.kind === 'registry' && row.codeSealed ? vault.openText('code', row.codeSealed, `check:${row.id}`) : null;
    const detail: StaffDetail = {
      ...base,
      what: row.kind,
      subject: { id: company.id, name: company.name },
      status: row.status === 'ok' && row.expiresAt && row.expiresAt <= now ? 'expired' : row.status,
      reference,
      accessCode,
      warnings,
      files,
      submittedAt: row.submittedAt,
    };
    return { detail, fileIds: new Set(files.map((f) => f.id)) };
  }

  // A suspended company that waits for a person to review it.
  if (staff.role !== 'admin' || !deps.config.features.companyChecks) throw notFound('Item not found');
  const company = await db.companies.byId(id);
  if (!company || !company.suspendedAt) throw notFound('Item not found');
  const open = await db.reports.countOpen('company', company.id, 'fee');
  const detail: StaffDetail = { ...base, what: 'suspension', subject: { id: company.id, name: company.name }, status: 'suspended', reference: String(open), warnings: ['fee_reports'], submittedAt: company.suspendedAt };
  return { detail, fileIds: new Set() };
}

/** The page of one item. Opening it is written in the log. */
export async function openItem(deps: Deps, staff: StaffInfo, kind: StaffItemKind, id: string): Promise<StaffDetail> {
  const { detail } = await resolve(deps, staff, kind, id);
  await audit(deps.db, staff, 'open', kind, id);
  return detail;
}

/** One photo of an item, unlocked for this look. Only the files the item itself points to can be read. Every look is written in the log. */
export async function readItemFile(deps: Deps, staff: StaffInfo, kind: StaffItemKind, id: string, fileId: string): Promise<{ bytes: Buffer; label: string }> {
  const { detail, fileIds } = await resolve(deps, staff, kind, id);
  if (!fileIds.has(fileId)) throw notFound('Not found');
  const file = await deps.db.privateFiles.byId(fileId);
  if (!file) throw notFound('Not found');
  const bytes = await deps.vault.get(file.id, file.wrappedKey, file.keyVersion);
  await audit(deps.db, staff, 'view_file', kind, id);
  return { bytes, label: detail.files.find((f) => f.id === fileId)?.label ?? 'file' };
}

/* ---------- decide ---------- */

export async function decideItem(deps: Deps, staff: StaffInfo, kind: StaffItemKind, id: string, body: StaffDecisionBody): Promise<void> {
  if (kind === 'verification') return decideVerification(deps, staff, id, body);
  if (kind === 'company_check') return decideCompanyCheck(deps, staff, id, body);
  return decideSuspension(deps, staff, id, body);
}

const reasonNeeded = (body: StaffDecisionBody): void => {
  if (body.decision === 'reject' && body.note.length < 3) throw unprocessable('note_needed', 'Tell the person what to fix');
};

const keepUntil = (): string => new Date(Date.now() + trustLimits.checkFilesKeepDays * DAY_SEC * 1000).toISOString();

async function decideVerification(deps: Deps, staff: StaffInfo, id: string, body: StaffDecisionBody): Promise<void> {
  const { db } = deps;
  if (!deps.config.features.verification) throw notFound('Item not found');
  const now = nowIso();
  const row: VerificationRow | undefined = await db.verification.byId(id);
  if (!row) throw notFound('Item not found');
  if (row.status !== 'pending') throw conflict('already_decided', 'This one was already decided');
  reasonNeeded(body);
  const approve = body.decision === 'approve';

  let expiresAt: string | null = null;
  let lastDay: string | null = null;
  if (approve && row.level === 'work_ready') {
    const gaps = await workReadyGaps(db, row.userId, now);
    if (gaps.length > 0) throw unprocessable('not_ready', 'The papers are not all there', { missing: gaps });
    lastDay = body.validUntil ?? null;
    if (!lastDay) throw unprocessable('date_needed', 'Write the last day of the residence permit');
    if (lastDay < dayOf(now) || lastDay > dayOf(new Date(Date.now() + FIFTEEN_YEARS_SEC * 1000).toISOString())) throw unprocessable('bad_date', 'This date does not look right');
    expiresAt = endOfDay(lastDay);
  }

  await db.transaction(async (tx) => {
    const done = await tx.verification.decide(id, { status: approve ? 'approved' : 'rejected', decidedAt: now, decidedBy: staff.staffId, expiresAt, note: approve ? '' : body.note });
    if (!done) throw conflict('already_decided', 'This one was already decided');
    // The selfie and the photo of the paper are kept for 30 days only, then deleted. The result stays.
    await tx.privateFiles.setDeleteAfter([row.selfieFileId, row.idFileId].filter((x): x is string => !!x), keepUntil());
    if (approve && row.level === 'work_ready') {
      await tx.papers.documents.markChecked(row.userId, ['residence_permit', 'nif', 'niss'], staff.staffId, now);
      const permit = await tx.papers.documents.byKind(row.userId, 'residence_permit');
      // The date the checker read on the permit is the one that counts.
      if (permit && lastDay) await tx.papers.documents.update(permit.id, row.userId, { validUntil: lastDay }, now);
    }
    await notify(tx.notifications, { userId: row.userId, type: 'check_result', target: { type: 'verification', id }, data: { status: approve ? 'approved' : 'rejected', kind: row.level } });
    await audit(tx, staff, approve ? 'approve' : 'reject', 'verification', id);
  });
}

async function decideCompanyCheck(deps: Deps, staff: StaffInfo, id: string, body: StaffDecisionBody): Promise<void> {
  const { db } = deps;
  if (!deps.config.features.companyChecks) throw notFound('Item not found');
  const now = nowIso();
  const row: CompanyCheckRow | undefined = await db.checks.companyChecks.byId(id);
  if (!row) throw notFound('Item not found');
  if (row.status !== 'pending') throw conflict('already_decided', 'This one was already decided');
  reasonNeeded(body);
  const approve = body.decision === 'approve';
  const kind = row.kind as CompanyCheckKind;

  let paperEnd: string | null = null;
  if (approve && (kind === 'tax' || kind === 'social_security')) {
    paperEnd = body.validUntil ?? row.validUntil;
    if (!paperEnd) throw unprocessable('date_needed', 'Write the last day that is printed on the paper');
    if (paperEnd < dayOf(now) || paperEnd > dayOf(new Date(Date.now() + 2 * 365 * DAY_SEC * 1000).toISOString())) throw unprocessable('bad_date', 'This date does not look right');
  }
  const expiresAt = approve ? checkEnd(kind, now, paperEnd) : null;

  await db.transaction(async (tx) => {
    const done = await tx.checks.companyChecks.decide(row, { status: approve ? 'ok' : 'failed', checkedAt: now, checkedBy: staff.staffId, expiresAt, validUntil: paperEnd ?? undefined, note: approve ? '' : body.note });
    if (!done) throw conflict('already_decided', 'This one was already decided');
    await tx.privateFiles.setDeleteAfter([row.fileId, row.selfieFileId, row.idFileId].filter((x): x is string => !!x), keepUntil());
    await refreshCompany(tx, row.companyId, now);
    const company = await tx.companies.byId(row.companyId);
    if (company) await notify(tx.notifications, { userId: company.ownerId, type: 'check_result', target: { type: 'company_check', id }, data: { status: approve ? 'approved' : 'rejected', kind: row.kind } });
    await audit(tx, staff, approve ? 'approve' : 'reject', 'company_check', id);
  });
}

/** Fee reports suspended an agency. An admin looks at the case: approve = open the page again, reject = the suspension stays. */
async function decideSuspension(deps: Deps, staff: StaffInfo, id: string, body: StaffDecisionBody): Promise<void> {
  const { db } = deps;
  if (staff.role !== 'admin' || !deps.config.features.companyChecks) throw notFound('Item not found');
  const now = nowIso();
  const company = await db.companies.byId(id);
  if (!company || !company.suspendedAt) throw notFound('Item not found');
  if ((await db.reports.countOpen('company', id, 'fee')) === 0) throw conflict('already_decided', 'This one was already decided');
  const reinstate = body.decision === 'approve';
  await db.transaction(async (tx) => {
    await tx.reports.closeOpen('company', id, 'fee', reinstate ? 'dismissed' : 'actioned');
    if (reinstate) {
      await tx.companies.setSuspended(id, null, now);
      await refreshCompany(tx, id, now); // it wears the mark again only if every check of its list is still good
    }
    await audit(tx, staff, reinstate ? 'reinstate' : 'keep_suspended', 'suspension', id);
  });
}

/* ---------- take back ---------- */

/** A check turned out to be false. The tick goes at once; for a person the account is blocked too; the note stays for the team. */
export async function revokeItem(deps: Deps, staff: StaffInfo, kind: StaffItemKind, id: string, body: StaffRevokeBody): Promise<void> {
  const { db } = deps;
  const now = nowIso();
  if (kind === 'verification') {
    if (!deps.config.features.verification) throw notFound('Item not found');
    const row = await db.verification.byId(id);
    if (!row) throw notFound('Item not found');
    if (row.status !== 'approved') throw conflict('not_approved', 'Only a tick that is given can be taken back');
    await db.transaction(async (tx) => {
      await tx.verification.setStatus(id, 'revoked', body.note, now);
      // Work-ready rests on the ID check: without it, it goes too.
      if (row.level === 'id') {
        const work = await tx.verification.get(row.userId, 'work_ready');
        if (work?.status === 'approved') await tx.verification.setStatus(work.id, 'revoked', 'The ID check was taken back', now);
      }
      // A new request of this person that still waits is closed too, so nobody can accept it by mistake.
      const closed = await tx.verification.closeWaiting(row.userId, 'The check was taken back', now);
      await tx.privateFiles.setDeleteAfter(closed.flatMap((c) => [c.selfieFileId, c.idFileId]).filter((x): x is string => !!x), keepUntil());
      await tx.papers.documents.markUnchecked(row.userId, ['residence_permit', 'nif', 'niss'], 'added', now);
      await tx.papers.shares.stopForWorker(row.userId, now);
      await tx.users.suspend(row.userId, now);
      await audit(tx, staff, 'revoke', 'verification', id);
    });
    return;
  }
  if (kind === 'company_check') {
    if (!deps.config.features.companyChecks) throw notFound('Item not found');
    const row = await db.checks.companyChecks.byId(id);
    if (!row) throw notFound('Item not found');
    if (row.status !== 'ok') throw conflict('not_approved', 'Only a check that is given can be taken back');
    const company = await db.companies.byId(row.companyId);
    await db.transaction(async (tx) => {
      await tx.checks.companyChecks.close(row.companyId, row.kind, 'revoked', body.note, now);
      await refreshCompany(tx, row.companyId, now); // the mark goes at once, and every paper it was allowed to see is closed
      // The owner must not find the mark gone without a word. (A person whose tick is taken back is blocked, so nothing is sent to them.)
      if (company) await notify(tx.notifications, { userId: company.ownerId, type: 'check_result', target: { type: 'company_check', id }, data: { status: 'revoked', kind: row.kind } });
      await audit(tx, staff, 'revoke', 'company_check', id);
    });
    return;
  }
  throw notFound('Item not found');
}
