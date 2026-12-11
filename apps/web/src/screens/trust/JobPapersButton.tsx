import type { Job, JobRequirements } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useJobRequirements, useSetJobRequirements, useTrustFeatures } from '@/lib/api/hooks/trust';
import { errorText } from '@/lib/error-text';
import { NO_REQUIREMENTS, RequirementsPicker } from './RequirementsPicker';

/** "Papers needed" on a job of my company. It is not drawn at all while the private papers box is switched off. */
export function JobPapersButton({ job }: { job: Job }) {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const [open, setOpen] = useState(false);
  if (!features.privateDocuments) return null;
  return (
    <>
      <Button variant="soft" size="sm" className="bg-white hover:bg-slate-100" aria-label={`${t('papers.require.edit')} – ${job.title}`} onClick={() => setOpen(true)}>
        {t('papers.require.edit')}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('papers.require.editTitle', { title: job.title })}>
        {/* Mounted only while open, so the saved list is read fresh each time. */}
        {open && <RequirementsForm job={job} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function RequirementsForm({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useTranslation();
  const current = useJobRequirements(job.id);
  const save = useSetJobRequirements();
  // Null until the person changes something: until then the saved list is shown.
  const [edited, setEdited] = useState<JobRequirements | null>(null);
  const value = edited ?? current.data?.requirements ?? NO_REQUIREMENTS;

  const submit = () => {
    if (save.isPending || !current.data) return;
    save.mutate(
      { jobId: job.id, body: value },
      {
        onSuccess: () => {
          toast.show(t('papers.require.saved'));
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
        submit();
      }}
      className="flex flex-col gap-4"
    >
      <h2 className="m-0 break-words pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('papers.require.editTitle', { title: job.title })}
      </h2>
      {current.isPending && <Loading className="py-6" />}
      {current.isError && <ErrorState error={current.error} onRetry={() => void current.refetch()} className="py-4" />}
      {current.data && (
        <>
          <RequirementsPicker value={value} onChange={setEdited} disabled={save.isPending} />
          <Button type="submit" size="lg" full loading={save.isPending}>
            {t('papers.require.save')}
          </Button>
        </>
      )}
    </form>
  );
}
