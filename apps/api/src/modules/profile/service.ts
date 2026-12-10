import {
  languageSchema,
  type Cv,
  type CvDocument,
  type CvSnapshot,
  type CvLang,
  type LanguageSkill,
  type OpenToWork,
  type Training,
  type TrustTick,
  type WorkCard,
  type WorkEntry,
  trustLimits,
} from '@banglarmokh/contracts';
import type { FeatureFlags } from '../../config.js';
import type { CvLinkRow, Database, TrainingRow, UserRow, WorkRow } from '../../db/index.js';
import { randomToken, sha256Hex } from '../../lib/crypto.js';
import { nowIso } from '../../lib/time.js';

/* The work card, the trust strip and the CV paper. Every rule about "who sees what" lives here, once. */

/** A bad or old JSON text becomes an empty list, never a crash. */
export function parseSkills(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function parseLanguages(json: string): LanguageSkill[] {
  try {
    const v: unknown = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    return v.flatMap((x) => {
      const r = languageSchema.safeParse(x);
      return r.success ? [r.data] : [];
    }).slice(0, 6);
  } catch {
    return [];
  }
}

export const toWorkEntry = (r: WorkRow): WorkEntry => ({
  id: r.id,
  title: r.title,
  employer: r.employer,
  city: r.city,
  startMonth: r.startMonth,
  endMonth: r.endMonth,
  confirmed: r.confirmedAt !== null,
});

export const toTraining = (r: TrainingRow): Training => ({ id: r.id, kind: r.kind as Training['kind'], title: r.title, issuer: r.issuer, year: r.year, validUntil: r.validUntil });

/** The job the person still has comes first, then the newest start. */
export function sortWork(rows: WorkRow[]): WorkRow[] {
  return [...rows].sort((a, b) => {
    if ((a.endMonth === null) !== (b.endMonth === null)) return a.endMonth === null ? -1 : 1;
    return b.startMonth.localeCompare(a.startMonth) || b.id.localeCompare(a.id);
  });
}

/** A licence first (it is what an employer looks for), then the newest year. */
export function sortTraining(rows: TrainingRow[]): TrainingRow[] {
  return [...rows].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'licence' ? -1 : 1;
    return (b.year ?? 0) - (a.year ?? 0) || b.id.localeCompare(a.id);
  });
}

export async function loadWorkCard(db: Database, userId: string): Promise<WorkCard> {
  const [history, training] = await Promise.all([db.profile.work.list(userId), db.profile.trainings.list(userId)]);
  return { history: sortWork(history).map(toWorkEntry), training: sortTraining(training).map(toTraining) };
}

/**
 * Who may read the work card (trade, languages, skills, work history, training): the person, their friends, and everybody when
 * the person chose "everyone". The default is friends, so the promise "strangers see only name, photo and city" still holds.
 */
export async function canSeeWorkCard(db: Database, viewerId: string, owner: Pick<UserRow, 'id' | 'workVisibility'>): Promise<boolean> {
  if (viewerId === owner.id) return true;
  if (owner.workVisibility === 'everyone') return true;
  return db.friends.areFriends(viewerId, owner.id);
}

/**
 * "Open to work". The person always sees their own setting. A visitor sees it only when the person is open to work AND the
 * audience allows this visitor: everybody, or companies that BanglarMokh has checked ("employers"), or nobody.
 */
export async function openToWorkFor(db: Database, viewerId: string, owner: UserRow): Promise<OpenToWork | null> {
  const value: OpenToWork = { on: owner.openToWork === 1, from: owner.openFrom, audience: owner.openAudience as OpenToWork['audience'] };
  if (viewerId === owner.id) return value;
  if (!value.on || value.audience === 'nobody') return null;
  if (value.audience === 'everyone') return value;
  const company = await db.companies.byOwner(viewerId);
  return company?.verifiedAt ? value : null;
}

/**
 * The ticks that were really checked, each with its date. Nothing is ever added here for money or by the person themself.
 * Level 1 is the SMS code from sign-up. The ID check and the Work-ready check are done by a person of the team (switch
 * FEATURE_VERIFICATION). The References tick needs two confirmed references (switch FEATURE_REFERENCES). A tick whose check
 * has run out, or was taken back, is not shown: only the rows that are "approved" and not past their end date count.
 */
export async function trustTicks(db: Database, user: Pick<UserRow, 'id' | 'createdAt'>, features: Pick<FeatureFlags, 'verification' | 'references'>): Promise<TrustTick[]> {
  const ticks: TrustTick[] = [{ level: 'phone', at: user.createdAt }];
  if (features.verification) {
    const now = nowIso();
    const rows = await db.verification.forUser(user.id);
    for (const level of ['id', 'work_ready'] as const) {
      const row = rows.find((r) => r.level === level);
      if (row && row.status === 'approved' && row.decidedAt && (row.expiresAt === null || row.expiresAt > now)) ticks.push({ level, at: row.decidedAt });
    }
  }
  if (features.references) {
    const when = await db.checks.references.trustedSince(user.id, trustLimits.referencesNeeded);
    if (when) ticks.push({ level: 'trusted', at: when });
  }
  return ticks;
}

/** The code in the QR of the CV. It is made the first time it is needed. */
export async function ensureTrustCode(db: Database, userId: string): Promise<string> {
  const existing = await db.profile.trust.codeOf(userId);
  if (existing) return existing;
  await db.profile.trust.create(userId, randomToken(24), nowIso());
  return (await db.profile.trust.codeOf(userId))!; // if two calls raced, both read the same row
}

/** A new secret for a CV link: 192 random bits. Only the hash is stored. */
export function newCvToken(): { token: string; hash: string } {
  const token = randomToken(24);
  return { token, hash: hashCvToken(token) };
}
export const hashCvToken = (token: string): string => sha256Hex(`cv-link:${token}`);

export interface CvOptions {
  lang: CvLang;
  showPhoto: boolean;
  showTick: boolean;
  phone: string | null;
}

/** The paper. It is made from the profile, so the person never types anything twice. */
export async function buildCvDocument(db: Database, owner: UserRow, options: CvOptions, features: Pick<FeatureFlags, 'verification' | 'references'>): Promise<CvDocument> {
  const card = await loadWorkCard(db, owner.id);
  const ticks = options.showTick ? await trustTicks(db, owner, features) : [];
  return {
    lang: options.lang,
    name: owner.name,
    nameBn: owner.nameBn,
    trade: owner.trade,
    city: owner.city,
    about: owner.bio,
    photoUrl: options.showPhoto ? owner.avatarUrl : null,
    phone: options.phone,
    languages: parseLanguages(owner.languages),
    skills: parseSkills(owner.skills),
    history: card.history.map(({ id: _id, ...rest }) => rest),
    training: card.training.map(({ id: _id, ...rest }) => rest),
    ticks,
    trustCode: options.showTick ? await ensureTrustCode(db, owner.id) : null,
    generatedAt: nowIso(),
  };
}

export const optionsOfLink = (link: CvLinkRow): CvOptions => ({
  lang: link.lang as CvLang,
  showPhoto: link.showPhoto === 1,
  showTick: link.showTick === 1,
  phone: link.phone,
});

/**
 * The CV as the Apply button and the chat button see it. It is made from the profile (one place to type everything).
 * The phone number is never part of it: the employer answers through the application chat. A person who only filled in the
 * old CV box (before the profile had a trade and skills) still works, with the numbers they typed there.
 * "null" means: nothing to send yet, so the app offers "Fill in your profile".
 */
export async function effectiveCv(db: Database, userId: string): Promise<Cv | null> {
  const me = await db.users.byId(userId);
  if (me) {
    const skills = parseSkills(me.skills);
    if (me.trade || skills.length > 0) {
      return { fullName: me.name, phone: '', legalStatus: '', city: me.city ?? '', skills: [me.trade, ...skills].filter(Boolean).join(', ').slice(0, 200), updatedAt: nowIso() };
    }
  }
  const legacy = await db.cvs.byUser(userId);
  return legacy ? { fullName: legacy.fullName, phone: legacy.phone, legalStatus: legacy.legalStatus, city: legacy.city, skills: legacy.skills, updatedAt: legacy.updatedAt } : null;
}

/** The copy an employer receives when the person applies: the same CV, without the "updated" time. */
export async function applicationCv(db: Database, userId: string): Promise<CvSnapshot | null> {
  const cv = await effectiveCv(db, userId);
  if (!cv) return null;
  const { updatedAt: _updatedAt, ...snapshot } = cv;
  return snapshot;
}
