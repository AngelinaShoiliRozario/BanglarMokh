import type { Applicant, DocumentKind } from '@banglarmokh/contracts';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useMyCompany } from '@/lib/api/hooks/jobs';
import { useAskForPapers, useJobRequirements, useTrustFeatures } from '@/lib/api/hooks/trust';
import { errorText } from '@/lib/error-text';
import { PAPER_ORDER } from '@/lib/trust';

/**
 * "Ask for papers" on one applicant. The button is drawn only while private papers are on. The company can ask only for the papers the job
 * lists (the server checks it too), and the worker decides what to share and for how long.
 */
export function AskForPapers({ applicant }: { applicant: Applicant }) {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const [open, setOpen] = useState(false);
  if (!features.privateDocuments) return null;
  const name = applicant.applicant.name;
  return (
    <>
      <Button
        variant="soft"
        size="sm"
        className="bg-white hover:bg-slate-100"
        icon={<FileText size={16} strokeWidth={2.2} aria-hidden="true" />}
        aria-label={`${t('companyTrust.ask.button')} – ${name}`}
        onClick={() => setOpen(true)}
      >
        {t('companyTrust.ask.button')}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('companyTrust.ask.title', { name })}>
        {open && <AskForm applicant={applicant} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function AskForm({ applicant, onClose }: { applicant: Applicant; onClose: () => void }) {
  const { t } = useTranslation();
  const name = applicant.applicant.name;
  const mine = useMyCompany();
  const requirements = useJobRequirements(applicant.job.id);
  const ask = useAskForPapers();
  const [picked, setPicked] = useState<Set<DocumentKind>>(() => new Set());
  const [tried, setTried] = useState(false);

  const heading = (
    <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
      {t('companyTrust.ask.title', { name })}
    </h2>
  );
  if (mine.isPending || requirements.isPending) {
    return (
      <div className="flex flex-col gap-3.5">
        {heading}
        <Loading className="py-6" />
      </div>
    );
  }
  if (mine.isError || requirements.isError) {
    const error = mine.error ?? requirements.error;
    return (
      <div className="flex flex-col gap-3.5">
        {heading}
        <ErrorState
          error={error}
          onRetry={() => {
            void mine.refetch();
            void requirements.refetch();
          }}
        />
      </div>
    );
  }

  const verified = mine.data.company?.verified === true;
  // Only the papers the job lists, in the usual order of the box.
  const listed = PAPER_ORDER.filter((k) => requirements.data.requirements.docs.includes(k));
  const toggle = (kind: DocumentKind) =>
    setPicked((before) => {
      const next = new Set(before);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  const none = picked.size === 0;

  const send = () => {
    setTried(true);
    if (none || ask.isPending) return;
    ask.mutate(
      { jobId: applicant.job.id, workerId: applicant.applicant.id, kinds: listed.filter((k) => picked.has(k)) },
      {
        onSuccess: () => {
          toast.show(t('companyTrust.ask.sent', { name }));
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex flex-col gap-3.5"
    >
      {heading}
      <p className="m-0 break-words text-sm leading-[21px] text-muted">{t('companyTrust.papers.forJob', { title: applicant.job.title })}</p>
      {!verified && <Note icon="triangle-exclamation">{t('companyTrust.ask.notVerified')}</Note>}
      {verified && listed.length === 0 && <Note icon="circle-info">{t('companyTrust.ask.noneListed')}</Note>}
      {verified && listed.length > 0 && (
        <>
          <p className="m-0 text-sm font-semibold leading-[21px] text-ink">{t('companyTrust.ask.intro')}</p>
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="mb-1.5 p-0 text-xs font-bold text-muted">{t('companyTrust.ask.pick')}</legend>
            {listed.map((kind) => (
              <label key={kind} className="flex min-h-12 items-center gap-3 rounded-2xl border border-line px-3 text-[15px] font-extrabold text-ink">
                <input type="checkbox" checked={picked.has(kind)} onChange={() => toggle(kind)} className="h-5 w-5 flex-none accent-brand" />
                <span className="min-w-0 break-words">{t(`papers.kind.${kind}`)}</span>
              </label>
            ))}
          </fieldset>
          {tried && none && (
            <p role="alert" className="m-0 text-xs font-semibold text-ptRed-600">
              {t('companyTrust.ask.nothing')}
            </p>
          )}
          <Button type="submit" size="lg" full loading={ask.isPending}>
            {t('companyTrust.ask.send')}
          </Button>
        </>
      )}
    </form>
  );
}
