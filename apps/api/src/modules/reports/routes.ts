import { createReportBodySchema, reportResultSchema } from '@banglarmokh/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { notFound, unprocessable } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';
import { limit } from '../../plugins/security.js';
import { notify } from '../notifications/service.js';
import { AUTO_HIDE_REPORTS } from '../posts/service.js';
import { refreshCompany } from '../trust/company-state.js';
import { blockUser } from '../shared.js';

interface Resolved {
  /** The person who wrote the thing (null for a group chat, which has no single author). */
  authorId: string | null;
  /** What to do when enough different people have reported it. Absent = a human must review. */
  hide?: () => Promise<void>;
  /** Tell the author their item was hidden. */
  hiddenNotice?: { targetType: string; targetId: string; snippet: string };
  /** The name to show the reporter. Set when the author's own name should stay private (the owner of a company). */
  displayName?: string;
  /** Only reports with this reason can hide the item (a company is suspended by fee reports, not by any complaint). */
  onlyReason?: string;
}

export const reportRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const { db, config } = deps;
  app.addHook('onRequest', app.authenticate);

  /** Find what is being reported. You can only report things you are allowed to see (no probing for hidden content). */
  async function resolve(me: string, targetType: string, targetId: string): Promise<Resolved> {
    const now = nowIso();
    switch (targetType) {
      case 'post': {
        const p = await db.posts.byIdVisible(targetId, me);
        if (!p) throw notFound('Post not found');
        return { authorId: p.authorId, hide: () => db.posts.setStatus(p.id, 'hidden', nowIso()), hiddenNotice: { targetType: 'post', targetId: p.id, snippet: p.text.slice(0, 80) } };
      }
      case 'reply': {
        const r = await db.replies.byId(targetId);
        const p = r ? await db.posts.byIdVisible(r.postId, me) : undefined;
        if (!r || !p) throw notFound('Answer not found');
        const hideReply = () =>
          db.transaction(async (tx) => {
            await tx.replies.setStatus(r.id, 'hidden');
            await tx.posts.adjustReplies(r.postId, -1);
          });
        return { authorId: r.authorId, hide: hideReply, hiddenNotice: { targetType: 'post', targetId: p.id, snippet: r.text.slice(0, 80) } };
      }
      case 'story': {
        const s = await db.stories.byIdVisible(targetId, me, now);
        if (!s) throw notFound('Story not found');
        return { authorId: s.authorId, hide: () => db.stories.softDelete(s.id, nowIso()) };
      }
      case 'user': {
        const u = await db.users.byId(targetId);
        // If they blocked you, they stay invisible to you. If you blocked them, you may still report them.
        if (!u || u.status !== 'active' || (await db.blocks.blockedBy(targetId, me))) throw notFound('Person not found');
        return { authorId: u.id };
      }
      case 'message': {
        const m = await db.chats.messageById(targetId);
        if (!m || !(await db.chats.membership(m.conversationId, me))) throw notFound('Message not found');
        return { authorId: m.senderId };
      }
      case 'chat': {
        const c = await db.chats.byId(targetId);
        if (!c || !(await db.chats.membership(c.id, me))) throw notFound('Chat not found');
        if (c.kind === 'group') return { authorId: null };
        const peer = (await db.chats.members(c.id)).find((m) => m.userId !== me);
        return { authorId: peer?.userId ?? null };
      }
      case 'job': {
        const j = await db.jobs.byId(targetId, me);
        if (!j || j.status !== 'active') throw notFound('Job not found');
        const owner = await db.users.byId(j.ownerId);
        // If the employer blocked you, their job stays invisible to you. If you blocked them, you may still report it.
        if (!owner || owner.status !== 'active' || (await db.blocks.blockedBy(j.ownerId, me))) throw notFound('Job not found');
        return {
          authorId: j.ownerId,
          displayName: j.companyName,
          hide: () => db.jobs.setStatus(j.id, 'hidden', nowIso()),
          hiddenNotice: { targetType: 'job', targetId: j.id, snippet: j.title.slice(0, 80) },
        };
      }
      case 'service': {
        const sv = await db.services.byId(targetId);
        if (!sv || sv.status !== 'active') throw notFound('Service not found');
        const owner = await db.users.byId(sv.ownerId);
        if (!owner || owner.status !== 'active' || (await db.blocks.blockedBy(sv.ownerId, me))) throw notFound('Service not found');
        return {
          authorId: sv.ownerId,
          hide: () => db.services.update(sv.id, { status: 'hidden' }, nowIso()),
          hiddenNotice: { targetType: 'service', targetId: sv.id, snippet: sv.title.slice(0, 80) },
        };
      }
      case 'company': {
        // A company page can be reported when the checks are on. Three trusted reports about FEES suspend it until a person reviews the case.
        if (!config.features.companyChecks) throw notFound('Company not found');
        const c = await db.companies.byId(targetId);
        if (!c) throw notFound('Company not found');
        const owner = await db.users.byId(c.ownerId);
        if (!owner || owner.status !== 'active' || (await db.blocks.blockedBy(c.ownerId, me))) throw notFound('Company not found');
        return {
          authorId: c.ownerId,
          displayName: c.name,
          onlyReason: 'fee',
          hide: () =>
            db.transaction(async (tx) => {
              await tx.companies.setSuspended(c.id, now, now);
              await tx.jobs.hideActiveOfCompany(c.id, now);
              await refreshCompany(tx, c.id, now); // takes the mark away and closes every paper it was allowed to see
            }),
          hiddenNotice: { targetType: 'company', targetId: c.id, snippet: c.name.slice(0, 80) },
        };
      }
      case 'tag': {
        // Only a tag that a stranger can see (it has public posts and is not hidden) can be reported. 3 trusted reports hide it.
        const t = await db.tags.byId(targetId);
        if (!t || t.hidden || (await db.tags.publicPostCount(t.id)) === 0) throw notFound('Tag not found');
        return { authorId: null, hide: () => db.tags.setHidden(t.id, true) };
      }
      default:
        throw unprocessable('bad_target', 'This cannot be reported');
    }
  }

  app.post(
    '/',
    { config: limit(deps, 20, '1 hour'), schema: { body: createReportBodySchema, response: { 200: reportResultSchema } } },
    async (req) => {
      const me = req.userId;
      const { targetType, targetId, reason, details, alsoBlock } = req.body;
      const target = await resolve(me, targetType, targetId);
      if (target.authorId === me) throw unprocessable('self_report', 'You cannot report your own content');

      const inserted = await db.reports.insert({
        id: newId(), reporterId: me, targetType, targetId, reason, details: details ?? null, createdAt: nowIso(),
      });

      // Enough different, established accounts reported it: hide it now, a person reviews it later.
      // (A report with another reason, for example "other", never suspends a company, whatever the number.)
      if (inserted && target.hide && (!target.onlyReason || reason === target.onlyReason)) {
        const cutoff = new Date(Date.now() - config.reportMinAccountAgeSec * 1000).toISOString();
        const trusted = await db.reports.countTrusted(targetType, targetId, cutoff, target.onlyReason);
        if (trusted >= AUTO_HIDE_REPORTS && trusted - 1 < AUTO_HIDE_REPORTS) {
          // (only on the report that crosses the line, so the author gets one notice, not many)
          await target.hide();
          if (target.authorId && target.hiddenNotice) {
            await notify(db.notifications, {
              userId: target.authorId,
              type: 'moderation',
              target: { type: target.hiddenNotice.targetType, id: target.hiddenNotice.targetId },
              data: { snippet: target.hiddenNotice.snippet },
            });
          }
        }
      }

      let blocked = false;
      if (alsoBlock && target.authorId) {
        await blockUser(db, me, target.authorId);
        blocked = true;
      }
      const author = target.authorId ? await db.users.byId(target.authorId) : undefined;
      return { ok: true as const, blocked, authorName: target.displayName ?? author?.name ?? null };
    },
  );
};
