import {
  idParamsSchema,
  jobRequirementsSchema,
  jobRequirementsViewSchema,
  type DocumentKind,
  type JobRequirements,
  type LanguageSkill,
} from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { DocumentRow } from '../../db/index.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { ownedJobFor, requireCompany, visibleJobFor } from '../marketplace/guards.js';
import { parseLanguages } from '../profile/service.js';
import { dayOf, textList } from './common.js';

/** "Portuguese basic" means A2 or better. "Portuguese good" means B1 or better. */
const LEVELS_FOR = {
  basic: new Set(['native', 'c2', 'c1', 'b2', 'b1', 'a2']),
  good: new Set(['native', 'c2', 'c1', 'b2', 'b1']),
} as const;

const PORTUGUESE_NAMES = new Set(['portuguese', 'portugues', 'portugese', 'pt', 'পর্তুগিজ', 'পর্তুগীজ', 'পর্তুগিস']);
// Only the accents of Latin letters are removed ("Português" -> "portugues"). Bangla vowel signs are marks too, so they must stay.
const LATIN_ACCENTS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g');
const plain = (text: string): string => text.normalize('NFD').replace(LATIN_ACCENTS, '').normalize('NFC').trim().toLowerCase();

/** Does the person say they speak Portuguese well enough? (The name is free text, so a few spellings count.) */
export function portugueseMeets(languages: LanguageSkill[], need: 'basic' | 'good'): boolean {
  return languages.some((l) => PORTUGUESE_NAMES.has(plain(l.name)) && LEVELS_FOR[need].has(l.level));
}

/** A paper in the box counts when it has something in it and has not run out. */
function counts(d: DocumentRow, today: string): boolean {
  if (d.fileId === null && d.numberSealed === null) return false;
  if (d.status === 'expired' || d.status === 'rejected') return false;
  if (d.validUntil && d.validUntil < today) return false;
  return true;
}

/**
 * The papers a job needs (Phase 7). The employer picks them when writing the job; the worker sees
 * "You have 3 of 4" before applying. Nothing is shared by looking at this page: sharing happens only when the worker says yes.
 */
export const requirementRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db } = deps;
  app.addHook('onRequest', app.authenticate);

  async function view(jobId: string, viewerId: string, isOwner: boolean) {
    const row = await db.checks.jobRequirements.get(jobId);
    const requirements: JobRequirements = {
      docs: textList(row?.docs ?? '[]') as DocumentKind[],
      portuguese: (row?.portuguese as JobRequirements['portuguese']) ?? null,
    };
    const total = requirements.docs.length + (requirements.portuguese ? 1 : 0);
    if (isOwner || total === 0) return { requirements, mine: null };
    const today = dayOf(nowIso());
    const have = new Set((await db.papers.documents.list(viewerId)).filter((d) => counts(d, today)).map((d) => d.kind));
    const items = requirements.docs.map((kind) => ({ key: kind as string, met: have.has(kind) }));
    if (requirements.portuguese) {
      const me = await db.users.byId(viewerId);
      items.push({ key: 'portuguese', met: !!me && portugueseMeets(parseLanguages(me.languages), requirements.portuguese) });
    }
    return { requirements, mine: { met: items.filter((i) => i.met).length, total: items.length, items } };
  }

  app.get('/jobs/:id/requirements', { schema: { params: idParamsSchema, response: { 200: jobRequirementsViewSchema } } }, async (req) => {
    const job = await visibleJobFor(db, req.userId, req.params.id);
    return view(job.id, req.userId, job.ownerId === req.userId);
  });

  app.put(
    '/jobs/:id/requirements',
    { config: limit(deps, 60, '1 hour'), schema: { params: idParamsSchema, body: jobRequirementsSchema, response: { 200: jobRequirementsViewSchema } } },
    async (req) => {
      const job = await ownedJobFor(db, req.userId, req.params.id);
      await requireCompany(db, req.userId);
      await db.checks.jobRequirements.put({
        jobId: job.id,
        docs: JSON.stringify([...new Set(req.body.docs)]),
        portuguese: req.body.portuguese,
        updatedAt: nowIso(),
      });
      return view(job.id, req.userId, true);
    },
  );
};
