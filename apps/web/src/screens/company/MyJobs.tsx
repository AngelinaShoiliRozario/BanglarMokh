import type { Job } from '@banglarmokh/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast } from '@/components/ui/Toast';
import { useDeleteJob, useSetJobStatus } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { JobQuestions } from '@/screens/jobs/JobQuestions';

const SMALL_BTN = 'rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold transition hover:bg-slate-50 disabled:opacity-50';

/** The jobs of my company: open or close them, answer questions, delete them. */
export function MyJobs({ jobs }: { jobs: Job[] }) {
  const { t } = useTranslation();
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <h3 className="text-sm font-extrabold text-slate-900">{t('company.jobs.title')}</h3>
      {jobs.length === 0 ? (
        <p className="text-xs text-slate-500">{t('company.jobs.empty')}</p>
      ) : (
        <ul className="list-none space-y-3 p-0">
          {jobs.map((job) => (
            <MyJobRow key={job.id} job={job} />
          ))}
        </ul>
      )}
    </section>
  );
}

function MyJobRow({ job }: { job: Job }) {
  const { t } = useTranslation();
  const panelId = useId();
  const [qa, setQa] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const setStatus = useSetJobStatus();
  const remove = useDeleteJob();
  const open = job.status === 'active';
  const place = [job.location, cityLabel(t, job.city)].filter(Boolean).join(', ');

  return (
    <li className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="m-0 truncate text-xs font-bold text-slate-900">{job.title}</h4>
          <p className="m-0 truncate text-[10px] text-slate-500">
            {place} • {job.salary}
          </p>
          <p className="m-0 mt-0.5 text-[10px] font-semibold text-slate-600">{t('company.jobs.applicants', { count: job.applicantCount ?? 0 })}</p>
        </div>
        <span className={cn('shrink-0 rounded-sm px-1.5 py-0.5 text-[9px] font-bold', open ? 'bg-emerald-100 text-ptGreen-700' : 'bg-slate-200 text-slate-600')}>
          {open ? t('company.jobs.open') : t('company.jobs.closed')}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-expanded={qa}
          aria-controls={qa ? panelId : undefined}
          aria-label={`${t('company.jobs.qa', { count: job.questionCount })} – ${job.title}`}
          onClick={() => setQa((v) => !v)}
          className={cn(SMALL_BTN, 'text-slate-700')}
        >
          {t('company.jobs.qa', { count: job.questionCount })}
        </button>
        <button
          type="button"
          disabled={setStatus.isPending}
          onClick={() => setStatus.mutate({ id: job.id, status: open ? 'closed' : 'active' }, { onError: (e) => toast.error(errorText(e)) })}
          className={cn(SMALL_BTN, 'text-slate-700')}
        >
          {open ? t('company.jobs.close') : t('company.jobs.reopen')}
        </button>
        <button type="button" onClick={() => setConfirm(true)} className={cn(SMALL_BTN, 'text-ptRed-600')}>
          {t('company.jobs.remove')}
        </button>
      </div>

      {qa && <JobQuestions job={job} id={panelId} owner />}

      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('company.jobs.removeTitle')}
        body={t('company.jobs.removeBody')}
        confirm={t('company.jobs.remove')}
        danger
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate(job.id, {
            onSuccess: () => setConfirm(false),
            onError: (e) => {
              setConfirm(false);
              toast.error(errorText(e));
            },
          })
        }
      />
    </li>
  );
}
