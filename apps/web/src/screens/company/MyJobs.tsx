import type { Job } from '@banglarmokh/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast } from '@/components/ui/Toast';
import { useDeleteJob, useSetJobStatus } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { JobQuestions } from '@/screens/jobs/JobQuestions';
import { JobPapersButton } from '@/screens/trust/JobPapersButton';

/** The jobs of my company: open or close them, answer questions, delete them. */
export function MyJobs({ jobs }: { jobs: Job[] }) {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-white p-4">
      <h3 className="m-0 text-[17px] font-extrabold leading-snug text-ink">{t('company.jobs.title')}</h3>
      {jobs.length === 0 ? (
        <p className="m-0 text-sm text-muted-2">{t('company.jobs.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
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
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-field p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="m-0 truncate text-[15px] font-extrabold text-ink">{job.title}</h4>
          <p className="m-0 truncate text-[13px] text-muted">
            {place} • {job.salary}
          </p>
          <p className="m-0 mt-0.5 text-[13px] font-bold text-slate-700">{t('company.jobs.applicants', { count: job.applicantCount ?? 0 })}</p>
        </div>
        <span className={cn('flex h-5 flex-none items-center rounded-md px-1.5 text-[11px] font-extrabold', open ? 'bg-brand-tint text-ptGreen-600' : 'bg-slate-200 text-slate-600')}>
          {open ? t('company.jobs.open') : t('company.jobs.closed')}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="soft"
          size="sm"
          className="bg-white hover:bg-slate-100"
          aria-expanded={qa}
          aria-controls={qa ? panelId : undefined}
          aria-label={`${t('company.jobs.qa', { count: job.questionCount })} – ${job.title}`}
          onClick={() => setQa((v) => !v)}
        >
          {t('company.jobs.qa', { count: job.questionCount })}
        </Button>
        <Button
          variant="soft"
          size="sm"
          className="bg-white hover:bg-slate-100"
          disabled={setStatus.isPending}
          onClick={() => setStatus.mutate({ id: job.id, status: open ? 'closed' : 'active' }, { onError: (e) => toast.error(errorText(e)) })}
        >
          {open ? t('company.jobs.close') : t('company.jobs.reopen')}
        </Button>
        <JobPapersButton job={job} />
        <Button variant="soft" size="sm" className="bg-white text-ptRed-600 hover:bg-ptRed-50" onClick={() => setConfirm(true)}>
          {t('company.jobs.remove')}
        </Button>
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
