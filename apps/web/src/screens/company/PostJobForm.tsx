import { accommodations, cities, jobCategories } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FIELD, Field } from '@/components/market/Field';
import { Fa } from '@/components/ui/Fa';
import { toast } from '@/components/ui/Toast';
import { useCreateJob } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { JOB_EMOJI, parsePerks } from '@/lib/marketplace';

type City = (typeof cities)[number];
type Category = (typeof jobCategories)[number];
type Accommodation = (typeof accommodations)[number];

const EMPTY = { title: '', city: 'Lisbon' as City, category: 'agriculture' as Category, salary: '', accommodation: 'none' as Accommodation, location: '', perks: '', language: '' };

/** "Post a New Job" card of the employer portal. The server allows 10 new jobs an hour and 25 open jobs. */
export function PostJobForm() {
  const { t } = useTranslation();
  const create = useCreateJob();
  const [v, setV] = useState(EMPTY);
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
        onSuccess: () => {
          setV(EMPTY);
          toast.show(t('company.post.done'));
        },
        onError: (err) => toast.error(errorText(err)),
      },
    );
  };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
        <Fa name="circle-plus" className="text-ptGreen-600" />
        {t('company.post.title')}
      </h3>
      <form onSubmit={submit} className="space-y-2.5 text-xs">
        <Field label={t('company.post.jobTitle')}>
          {(p) => <input {...p} value={v.title} maxLength={80} onChange={(e) => set('title')(e.target.value)} placeholder={t('company.post.jobTitlePlaceholder')} className={FIELD} />}
        </Field>
        <div className="grid grid-cols-2 gap-2">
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
                    {`${JOB_EMOJI[c]} ${t(`jobs.categories.${c}`)}`}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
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
        <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold leading-snug text-amber-900">
          <Fa name="triangle-exclamation" className="mt-0.5 flex-none text-amber-600" />
          <span>{t('company.post.rule')}</span>
        </p>
        <button
          type="submit"
          disabled={!ready || create.isPending}
          aria-busy={create.isPending || undefined}
          className="w-full rounded-xl bg-ptGreen-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-ptGreen-700 disabled:opacity-50"
        >
          {t('company.post.submit')}
        </button>
      </form>
    </section>
  );
}
