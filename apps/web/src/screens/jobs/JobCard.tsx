import type { Job } from '@banglarmokh/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Fa } from '@/components/ui/Fa';
import { toast } from '@/components/ui/Toast';
import { useContactJob } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { cityLabel, relativeTime } from '@/lib/format';
import { isFresh } from '@/lib/marketplace';
import { paths } from '@/lib/paths';
import { JobQuestions } from './JobQuestions';

interface JobCardProps {
  job: Job;
  onApply: (job: Job) => void;
}

/** One job, drawn like the design: company, title, place, pay, perks, then "1-Tap Apply", questions and message. */
export function JobCard({ job, onApply }: JobCardProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const contact = useContactJob();

  const place = [job.location, cityLabel(t, job.city)].filter(Boolean).join(', ');
  const perks = [
    job.accommodation === 'provided' ? t('jobs.accommodation.chipProvided') : job.accommodation === 'shared' ? t('jobs.accommodation.chipShared') : null,
    ...job.perks,
  ].filter((p): p is string => !!p);
  const status = job.viewer.applicationStatus;

  const message = () => {
    if (contact.isPending) return;
    contact.mutate(job.id, {
      onSuccess: (chat) => navigate(paths.chat(chat.id)),
      onError: (e) => toast.error(errorText(e)),
    });
  };

  return (
    <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-bold text-ptGreen-700">{job.company.name}</span>
            {job.company.verified && (
              <>
                <Fa name="circle-check" className="flex-none text-xs text-ptGreen-600" />
                <span className="sr-only-label">{t('jobs.card.verified')}</span>
              </>
            )}
            <span className="flex-none rounded-sm bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold text-blue-700">
              {isFresh(job.createdAt) ? t('jobs.card.badgeNew') : t('jobs.card.badgeOpen')}
            </span>
          </div>
          <h2 className="m-0 mt-0.5 text-base font-extrabold text-slate-900">{job.title}</h2>
          <p className="m-0 mt-0.5 text-xs text-slate-500">
            <Fa name="location-dot" className="mr-1 text-ptRed-500" />
            {t('jobs.card.where', { place, when: relativeTime(job.createdAt, t, i18n.language) })}
          </p>
        </div>
        <span className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-ptGreen-700">{job.salary}</span>
      </div>

      {(perks.length > 0 || job.language) && (
        <div className="flex flex-wrap gap-1.5">
          {perks.map((perk) => (
            <span key={perk} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              <span aria-hidden="true">✓ </span>
              {perk}
            </span>
          ))}
          {job.language && (
            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              <span aria-hidden="true">🗣️ </span>
              {job.language}
            </span>
          )}
        </div>
      )}

      <div className="flex items-stretch gap-2 pt-1">
        {job.viewer.isOwner ? (
          <span className="flex flex-1 items-center justify-center rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-500">{t('jobs.card.yourJob')}</span>
        ) : job.viewer.applied ? (
          <span className="flex flex-1 cursor-default items-center justify-center gap-1.5 rounded-xl bg-emerald-100 py-2.5 text-xs font-bold text-ptGreen-700">
            <Fa name="check-double" />
            {status && status !== 'new' ? t(`jobs.status.${status}`) : t('jobs.card.applied')}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onApply(job)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-ptGreen-600 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-ptGreen-700 active:scale-[0.98]"
          >
            <Fa name="paper-plane" />
            {t('jobs.card.apply')}
          </button>
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={`${t('jobs.card.qa', { count: job.questionCount })} – ${job.title}`}
          onClick={() => setOpen((v) => !v)}
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          {t('jobs.card.qa', { count: job.questionCount })}
        </button>
        {!job.viewer.isOwner && (
          <>
            <button
              type="button"
              onClick={message}
              disabled={contact.isPending}
              aria-label={t('jobs.card.messageLabel', { company: job.company.name, title: job.title })}
              className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-ptGreen-700 hover:bg-emerald-50 disabled:opacity-50"
            >
              <Fa name="comment-dots" className="text-sm" />
            </button>
            <Link
              to={paths.report('job', job.id)}
              aria-label={t('jobs.card.report')}
              className="flex items-center rounded-xl border border-slate-200 px-2.5 text-xs text-slate-500 hover:bg-slate-50 hover:text-ptRed-600"
            >
              <Fa name="flag" className="text-sm" />
            </Link>
          </>
        )}
      </div>

      {open && <JobQuestions job={job} id={panelId} owner={job.viewer.isOwner} />}
    </article>
  );
}
