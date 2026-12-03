import type { Job } from '@banglarmokh/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { AREA } from '@/components/market/Field';
import { Fa } from '@/components/ui/Fa';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useApplyToJob, useCv } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';

interface ApplySheetProps {
  /** The job to apply for. Null keeps the sheet closed. */
  job: Job | null;
  onClose: () => void;
}

/** "1-Tap Fast Apply": the saved CV is sent with a short note. Nothing else leaves the phone. */
export function ApplySheet({ job, onClose }: ApplySheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={job !== null} onClose={onClose} title={job ? t('jobs.apply.srTitle', { title: job.title }) : ''}>
      {/* The body has its own state and is rebuilt for each job, so a note never moves from one job to another. */}
      {job && <ApplyBody key={job.id} job={job} onClose={onClose} />}
    </Sheet>
  );
}

function ApplyBody({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useTranslation();
  const noteId = useId();
  const cv = useCv();
  const apply = useApplyToJob();
  const [note, setNote] = useState('');
  const place = [job.location, cityLabel(t, job.city)].filter(Boolean).join(', ');

  const send = () => {
    if (apply.isPending) return;
    apply.mutate(
      { id: job.id, note: note.trim() },
      {
        onSuccess: () => {
          toast.show(t('jobs.apply.done'));
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  return (
    <div className="space-y-4">
      <div className="pr-10">
        <span className="rounded-sm bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ptGreen-700">{t('jobs.apply.tag')}</span>
        <h2 className="m-0 mt-1 text-base font-extrabold text-slate-900">{job.title}</h2>
        <p className="m-0 text-xs text-slate-500">{t('jobs.apply.at', { company: job.company.name, place })}</p>
      </div>

      {cv.isPending && <Loading className="py-6" />}
      {cv.isError && <ErrorState error={cv.error} onRetry={() => void cv.refetch()} className="py-4" />}

      {cv.data && !cv.data.cv && (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
          <p className="text-xs font-semibold leading-snug text-amber-900">{t('jobs.apply.noCv')}</p>
          <Link to={paths.cv} onClick={onClose} className="inline-block rounded-xl bg-ptGreen-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-ptGreen-700">
            {t('jobs.apply.buildCv')}
          </Link>
        </div>
      )}

      {cv.data?.cv && (
        <>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-ptRed-50 text-ptRed-500">
                <Fa name="file-pdf" className="text-lg" />
              </span>
              <div className="min-w-0">
                <p className="m-0 truncate text-xs font-bold text-slate-800">{t('jobs.apply.cvTitle', { name: cv.data.cv.fullName })}</p>
                <p className="m-0 text-[11px] font-medium leading-snug text-ptGreen-700">{t('jobs.apply.cvShared')}</p>
              </div>
            </div>
            <Fa name="circle-check" className="flex-none text-lg text-emerald-500" />
          </div>

          <div className="text-xs">
            <label htmlFor={noteId} className="mb-1 block font-semibold text-slate-600">
              {t('jobs.apply.note')}
            </label>
            <textarea
              id={noteId}
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('jobs.apply.notePlaceholder')}
              aria-describedby={`${noteId}-hint`}
              className={`${AREA} resize-none bg-white`}
            />
            <p id={`${noteId}-hint`} className="m-0 mt-1 text-[11px] text-slate-500">
              {t('jobs.apply.noteHint')}
            </p>
          </div>

          <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold leading-snug text-amber-900">
            <Fa name="triangle-exclamation" className="mt-0.5 flex-none text-amber-600" />
            <span>{t('jobs.apply.scam')}</span>
          </p>

          <button
            type="button"
            onClick={send}
            disabled={apply.isPending}
            aria-busy={apply.isPending || undefined}
            className="w-full rounded-2xl bg-ptGreen-600 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-ptGreen-700 disabled:opacity-60"
          >
            {t('jobs.apply.confirm')}
          </button>
        </>
      )}
    </div>
  );
}
