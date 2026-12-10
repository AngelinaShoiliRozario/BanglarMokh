import type { Job } from '@banglarmokh/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { IconButton, IconLink } from '@/components/ui/IconButton';
import { toast } from '@/components/ui/Toast';
import { useContactJob } from '@/lib/api/hooks/jobs';
import { useTrustFeatures } from '@/lib/api/hooks/trust';
import { errorText } from '@/lib/error-text';
import { cityLabel, relativeTime } from '@/lib/format';
import { isFresh } from '@/lib/marketplace';
import { paths } from '@/lib/paths';
import { JobQuestions } from './JobQuestions';

interface JobCardProps {
  job: Job;
  onApply: (job: Job) => void;
}

/** The small square buttons at the end of a card (Message, Report): 44px, warm grey, like the square buttons of the Profile screen. */
const SQUARE = 'rounded-xl text-xl';

/** One job: company, title, place, pay, perks, then "1-Tap Apply", questions and message. */
export function JobCard({ job, onApply }: JobCardProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const contact = useContactJob();
  // With company checks on, the company name opens the page of the company (its dated checks). Otherwise it is plain text.
  const companyPage = useTrustFeatures().companyChecks;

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

  /** The "Q&A (n)" button. It opens the public questions of the job. */
  const questions = (className: string) => (
    <Button
      variant="soft"
      className={`px-3.5 ${className}`}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-label={`${t('jobs.card.qa', { count: job.questionCount })} – ${job.title}`}
      onClick={() => setOpen((v) => !v)}
    >
      {t('jobs.card.qa', { count: job.questionCount })}
    </Button>
  );

  return (
    <article className="flex flex-col gap-3 rounded-[20px] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {companyPage ? (
              <Link to={paths.companyPage(job.company.id)} className="-my-[13px] inline-flex min-h-11 min-w-0 items-center text-[13px] font-extrabold text-ptGreen-600 hover:underline">
                <span className="truncate">{job.company.name}</span>
              </Link>
            ) : (
              <span className="truncate text-[13px] font-extrabold text-ptGreen-600">{job.company.name}</span>
            )}
            {job.company.verified && (
              <>
                <Fa name="circle-check" strokeWidth={2.2} className="flex-none text-[15px] text-ptGreen-600" />
                <span className="sr-only-label">{t('jobs.card.verified')}</span>
              </>
            )}
            <span className="flex h-5 flex-none items-center rounded-md bg-tone-4-bg px-1.5 text-[11px] font-extrabold text-tone-4-fg">
              {isFresh(job.createdAt) ? t('jobs.card.badgeNew') : t('jobs.card.badgeOpen')}
            </span>
          </div>
          <h2 className="m-0 mt-1 text-[17px] font-extrabold leading-snug text-ink">{job.title}</h2>
          <p className="m-0 mt-1 text-[13px] leading-[18px] text-muted">
            <Fa name="location-dot" strokeWidth={2.2} className="mr-1 text-ptRed-600" />
            {t('jobs.card.where', { place, when: relativeTime(job.createdAt, t, i18n.language) })}
          </p>
        </div>
        <span className="flex-none rounded-xl bg-brand-tint px-2.5 py-1.5 text-[13px] font-extrabold text-ptGreen-600">{job.salary}</span>
      </div>

      {(perks.length > 0 || job.language) && (
        <div className="flex flex-wrap gap-1.5">
          {perks.map((perk) => (
            <span key={perk} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
              <Fa name="check" strokeWidth={2.6} className="flex-none text-[13px] text-ptGreen-600" />
              {perk}
            </span>
          ))}
          {job.language && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-tone-0-bg px-2.5 py-1 text-xs font-bold text-tone-0-fg">
              <Fa name="language" strokeWidth={2.2} className="flex-none text-[13px]" />
              {job.language}
            </span>
          )}
        </div>
      )}

      {job.viewer.isOwner ? (
        <div className="flex items-center gap-2">
          <span className="flex h-11 flex-1 items-center justify-center rounded-xl bg-slate-100 text-sm font-bold text-muted">{t('jobs.card.yourJob')}</span>
          {questions('flex-none')}
        </div>
      ) : (
        // Two rows, so a long label (Bangla, Portuguese) never gets cut on a narrow phone: the main action has the whole width,
        // then the questions button and the two small buttons.
        <div className="flex flex-col gap-2">
          {job.viewer.applied ? (
            <span className="flex h-11 w-full cursor-default items-center justify-center gap-1.5 rounded-xl bg-brand-tint text-sm font-extrabold text-ptGreen-600">
              <Fa name="check-double" strokeWidth={2.2} className="text-base" />
              {status && status !== 'new' ? t(`jobs.status.${status}`) : t('jobs.card.applied')}
            </span>
          ) : (
            <Button full icon={<Fa name="paper-plane" strokeWidth={2.2} className="text-base" />} onClick={() => onApply(job)}>
              {t('jobs.card.apply')}
            </Button>
          )}
          <div className="flex items-center gap-2">
            {questions('min-w-0 flex-1')}
            <IconButton
              tone="tile"
              label={t('jobs.card.messageLabel', { company: job.company.name, title: job.title })}
              disabled={contact.isPending}
              onClick={message}
              className={`${SQUARE} text-ptGreen-600 disabled:opacity-50`}
            >
              <Fa name="comment-dots" strokeWidth={2.2} />
            </IconButton>
            <IconLink tone="tile" to={paths.report('job', job.id)} label={t('jobs.card.report')} className={`${SQUARE} text-muted hover:text-ptRed-600`}>
              <Fa name="flag" strokeWidth={2.2} />
            </IconLink>
          </div>
        </div>
      )}

      {open && <JobQuestions job={job} id={panelId} owner={job.viewer.isOwner} />}
    </article>
  );
}
