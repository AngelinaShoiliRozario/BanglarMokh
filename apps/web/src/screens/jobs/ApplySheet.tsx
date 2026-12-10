import type { Job } from '@banglarmokh/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AREA } from '@/components/market/Field';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useApplyToJob, useCv } from '@/lib/api/hooks/jobs';
import { useJobRequirements, useShareOnApply, useTrustFeatures } from '@/lib/api/hooks/trust';
import { ApiError } from '@/lib/api/http';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { JobNeeds, NO_SHARE, shareableKinds, type ShareChoice } from '@/screens/trust/JobNeeds';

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
  const features = useTrustFeatures();
  // What the job asks for ("You have 3 of 4"). Only asked while the private papers box is on, and a failure here never blocks applying.
  const needs = useJobRequirements(job.id, features.privateDocuments);
  const shareApi = useShareOnApply();
  const [note, setNote] = useState('');
  const [share, setShare] = useState<ShareChoice>(NO_SHARE);
  const [sending, setSending] = useState(false);
  const place = [job.location, cityLabel(t, job.city)].filter(Boolean).join(', ');
  const kinds = shareableKinds(needs.data);
  const sharing = share.on && job.company.verified && kinds.length > 0;

  const send = async () => {
    if (sending) return;
    setSending(true);
    try {
      await apply.mutateAsync({ id: job.id, note: note.trim() });
    } catch (e) {
      toast.error(errorText(e));
      setSending(false);
      return;
    }
    // The application is sent. Showing papers is a second step: a problem there must never hide that the application went through.
    if (sharing) {
      try {
        await shareApi.mutateAsync({ jobId: job.id, kinds, days: share.days });
        toast.show(t('papers.job.appliedShared'));
      } catch (e) {
        // "request_open" is worded for a company elsewhere ("you already asked this person"). Here it is the company that asked first.
        const reason = e instanceof ApiError && e.code === 'request_open' ? t('papers.job.requestOpen') : errorText(e);
        toast.error(t('papers.job.shareFailed', { reason }));
      }
    } else {
      toast.show(t('jobs.apply.done'));
    }
    onClose();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="pr-12">
        <span className="inline-flex h-5 items-center rounded-md bg-brand-tint px-2 text-[11px] font-extrabold uppercase tracking-wide text-ptGreen-600">{t('jobs.apply.tag')}</span>
        <h2 className="m-0 mt-1.5 text-[21px] font-extrabold leading-snug text-ink">{job.title}</h2>
        <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-muted">{t('jobs.apply.at', { company: job.company.name, place })}</p>
      </div>

      {cv.isPending && <Loading className="py-6" />}
      {cv.isError && <ErrorState error={cv.error} onRetry={() => void cv.refetch()} className="py-4" />}

      {cv.data && !cv.data.cv && (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-note p-4 text-center">
          <p className="m-0 text-sm font-semibold leading-snug text-note-ink">{t('jobs.apply.noCv')}</p>
          <ButtonLink to={paths.editProfile} onClick={onClose}>
            {t('jobs.apply.buildCv')}
          </ButtonLink>
        </div>
      )}

      {cv.data?.cv && (
        <>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-field p-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-ptRed-50 text-xl text-ptRed-600">
                <Fa name="file-pdf" />
              </span>
              <div className="min-w-0">
                <p className="m-0 truncate text-sm font-extrabold text-ink">{t('jobs.apply.cvTitle', { name: cv.data.cv.fullName })}</p>
                <p className="m-0 text-xs leading-snug text-ptGreen-600">{t(cv.data.cv.phone ? 'jobs.apply.cvShared' : 'jobs.apply.cvSharedProfile')}</p>
              </div>
            </div>
            <Fa name="circle-check" strokeWidth={2.2} className="flex-none text-[22px] text-ptGreen-600" />
          </div>

          {needs.data && <JobNeeds view={needs.data} companyVerified={job.company.verified} share={share} onShare={setShare} onLeave={onClose} />}

          <div>
            <label htmlFor={noteId} className="mb-1.5 block text-xs font-bold text-muted">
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
              className={`${AREA} resize-none`}
            />
            <p id={`${noteId}-hint`} className="m-0 mt-1.5 text-xs text-muted-2">
              {t('jobs.apply.noteHint')}
            </p>
          </div>

          <Note icon="triangle-exclamation">{t('jobs.apply.scam')}</Note>

          <Button size="lg" full loading={sending} onClick={() => void send()}>
            {t('jobs.apply.confirm')}
          </Button>
        </>
      )}
    </div>
  );
}
