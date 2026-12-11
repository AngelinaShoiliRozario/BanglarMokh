import type { JobRequirements } from '@banglarmokh/contracts';
import { accommodations, cities, jobCategories } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FIELD, Field } from '@/components/market/Field';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { Note } from '@/components/ui/Note';
import { toast } from '@/components/ui/Toast';
import { useCreateJob } from '@/lib/api/hooks/jobs';
import { useSetJobRequirements, useTrustFeatures } from '@/lib/api/hooks/trust';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { parsePerks } from '@/lib/marketplace';
import { hasRequirements, NO_REQUIREMENTS, RequirementsPicker } from '@/screens/trust/RequirementsPicker';

type City = (typeof cities)[number];
type Category = (typeof jobCategories)[number];
type Accommodation = (typeof accommodations)[number];

const EMPTY = { title: '', city: 'Lisbon' as City, category: 'agriculture' as Category, salary: '', accommodation: 'none' as Accommodation, location: '', perks: '', language: '' };

/** "Post a New Job" card of the employer portal. The server allows 10 new jobs an hour and 25 open jobs. */
export function PostJobForm() {
  const { t } = useTranslation();
  const create = useCreateJob();
  const features = useTrustFeatures();
  const saveNeeds = useSetJobRequirements();
  const [v, setV] = useState(EMPTY);
  const [needs, setNeeds] = useState<JobRequirements>(NO_REQUIREMENTS);
  const set = <K extends keyof typeof EMPTY>(key: K) => (value: (typeof EMPTY)[K]) => setV((old) => ({ ...old, [key]: value }));
  const ready = v.title.trim().length >= 3 && v.salary.trim().length >= 1;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || create.isPending) return;
    create.mutate(
      {
        title: v.title.trim(),
        city: v.city,
        category: v.category,
        salary: v.salary.trim(),
        accommodation: v.accommodation,
        location: v.location.trim(),
        perks: parsePerks(v.perks),
        language: v.language.trim(),
      },
      {
        onSuccess: (created) => {
          const asked = features.privateDocuments && hasRequirements(needs) ? needs : null;
          setV(EMPTY);
          setNeeds(NO_REQUIREMENTS);
          if (!asked) {
            toast.show(t('company.post.done'));
            return;
          }
          // The job exists now. The list of papers is a second step, so a failure here must never lose the job: the company can try again from "Papers needed".
          saveNeeds.mutate(
            { jobId: created.id, body: asked },
            {
              onSuccess: () => toast.show(t('company.post.done')),
              onError: () => toast.error(t('papers.require.notSaved')),
            },
          );
        },
        onError: (err) => toast.error(errorText(err)),
      },
    );
  };

  return (
    <section className="flex flex-col gap-4 rounded-[20px] bg-white p-4">
      <h3 className="m-0 flex items-center gap-2 text-[17px] font-extrabold leading-snug text-ink">
        <Fa name="circle-plus" strokeWidth={2.2} className="text-xl text-ptGreen-600" />
        {t('company.post.title')}
      </h3>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <Field label={t('company.post.jobTitle')}>
          {(p) => <input {...p} value={v.title} maxLength={80} onChange={(e) => set('title')(e.target.value)} placeholder={t('company.post.jobTitlePlaceholder')} className={FIELD} />}
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t('company.post.city')}>
            {(p) => (
              <select {...p} value={v.city} onChange={(e) => set('city')(e.target.value as City)} className={FIELD}>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {cityLabel(t, c)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('company.post.category')}>
            {(p) => (
              <select {...p} value={v.category} onChange={(e) => set('category')(e.target.value as Category)} className={FIELD}>
                {jobCategories.map((c) => (
                  <option key={c} value={c}>
                    {t(`jobs.categories.${c}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t('company.post.salary')}>
            {(p) => <input {...p} value={v.salary} maxLength={40} onChange={(e) => set('salary')(e.target.value)} placeholder={t('company.post.salaryPlaceholder')} className={FIELD} />}
          </Field>
          <Field label={t('company.post.accommodation')}>
            {(p) => (
              <select {...p} value={v.accommodation} onChange={(e) => set('accommodation')(e.target.value as Accommodation)} className={FIELD}>
                {accommodations.map((a) => (
                  <option key={a} value={a}>
                    {t(`jobs.accommodation.${a}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label={t('company.post.place')}>
          {(p) => <input {...p} value={v.location} maxLength={80} onChange={(e) => set('location')(e.target.value)} placeholder={t('company.post.placePlaceholder')} className={FIELD} />}
        </Field>
        <Field label={t('company.post.perks')}>
          {(p) => <input {...p} value={v.perks} maxLength={160} onChange={(e) => set('perks')(e.target.value)} placeholder={t('company.post.perksPlaceholder')} className={FIELD} />}
        </Field>
        <Field label={t('company.post.language')}>
          {(p) => <input {...p} value={v.language} maxLength={40} onChange={(e) => set('language')(e.target.value)} placeholder={t('company.post.languagePlaceholder')} className={FIELD} />}
        </Field>
        {features.privateDocuments && <RequirementsPicker value={needs} onChange={setNeeds} disabled={create.isPending} />}
        <Note icon="triangle-exclamation">{t('company.post.rule')}</Note>
        <Button type="submit" size="lg" full disabled={!ready} loading={create.isPending}>
          {t('company.post.submit')}
        </Button>
      </form>
    </section>
  );
}
