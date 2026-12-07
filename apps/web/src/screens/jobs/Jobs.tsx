import type { Job } from '@banglarmokh/contracts';
import { cities, jobCategories } from '@banglarmokh/contracts/constants';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/Chip';
import { Fa, type SolidIcon } from '@/components/ui/Fa';
import { SearchField } from '@/components/ui/SearchField';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useCv, useJobs } from '@/lib/api/hooks/jobs';
import { cityLabel } from '@/lib/format';
import { JOB_ICON } from '@/lib/marketplace';
import { paths } from '@/lib/paths';
import { useDebounced } from '@/lib/use-debounced';
import { ApplySheet } from './ApplySheet';
import { JobCard } from './JobCard';

type Category = (typeof jobCategories)[number] | '';

/** Jobs tab: CV banner, search and filters, and the list of open jobs. */
export function Jobs() {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState<Category>('');
  const [applying, setApplying] = useState<Job | null>(null);
  const q = useDebounced(text.trim(), 300);

  const jobs = useJobs({ city: city || undefined, category: category || undefined, q: q || undefined });
  const items = jobs.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(q || city || category);

  const chips: ReadonlyArray<{ id: Category; label: string; icon?: SolidIcon }> = [
    { id: '', label: t('jobs.categories.all') },
    ...jobCategories.map((id) => ({ id, label: t(`jobs.categories.${id}`), icon: JOB_ICON[id] })),
  ];

  return (
    <Screen className="bg-page">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-6 pt-3 [&>*]:flex-none">
        <h1 className="sr-only-label">{t('jobs.title')}</h1>
        <CvBanner />

        <section aria-label={t('jobs.filters.label')} className="flex flex-col gap-3 rounded-[20px] bg-white p-3">
          <div className="flex gap-2">
            <SearchField className="min-w-0 flex-1" value={text} onChange={setText} label={t('jobs.filters.searchLabel')} placeholder={t('jobs.filters.searchPlaceholder')} />
            <div className="relative flex-none">
              <label htmlFor="jobs-city" className="sr-only-label">
                {t('jobs.filters.cityLabel')}
              </label>
              <Fa name="location-dot" strokeWidth={2.2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-ptRed-600" />
              <select
                id="jobs-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="h-11 max-w-[150px] cursor-pointer appearance-none rounded-full bg-slate-100 pl-9 pr-8 text-sm font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-ptGreen-600/40"
              >
                <option value="">{t('jobs.filters.allCities')}</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {cityLabel(t, c)}
                  </option>
                ))}
              </select>
              <Fa name="chevron-down" strokeWidth={2.4} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-600" />
            </div>
          </div>

          <FilterPills
            label={t('jobs.filters.industryLabel')}
            value={category}
            onChange={setCategory}
            options={chips}
            pillClassName="h-[38px]"
          />
        </section>

        {jobs.isPending && (
          <div className="flex flex-col gap-3" role="status" aria-busy="true">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-44 rounded-[20px]" />
            ))}
          </div>
        )}
        {jobs.isError && <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />}
        {jobs.data && items.length === 0 && (
          <EmptyState icon={<Fa name="briefcase" className="text-2xl" />} body={filtered ? t('jobs.empty') : t('jobs.emptyFirst')} />
        )}
        {items.map((job) => (
          <JobCard key={job.id} job={job} onApply={setApplying} />
        ))}
        {jobs.hasNextPage && (
          <Button variant="soft" size="lg" full loading={jobs.isFetchingNextPage} onClick={() => void jobs.fetchNextPage()}>
            {t('jobs.showMore')}
          </Button>
        )}
      </main>

      <ApplySheet job={applying} onClose={() => setApplying(null)} />
    </Screen>
  );
}

/** The green card at the top of Jobs: it leads to the CV builder on the CV/Profile tab. */
function CvBanner() {
  const { t } = useTranslation();
  const cv = useCv();
  const has = Boolean(cv.data?.cv);
  return (
    <section className="relative flex items-center justify-between gap-3 overflow-hidden rounded-[20px] bg-ptGreen-600 p-4 text-white">
      <div className="relative z-10 min-w-0">
        <span className="inline-flex h-5 items-center rounded-md bg-white/20 px-2 text-[11px] font-extrabold uppercase tracking-wide">{t('jobs.cvBanner.tag')}</span>
        <h2 className="m-0 mt-1.5 text-base font-extrabold leading-snug">{t('jobs.cvBanner.title')}</h2>
        <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-white/85">{has ? t('jobs.cvBanner.subReady') : t('jobs.cvBanner.subEmpty')}</p>
      </div>
      <ButtonLink to={paths.cv} variant="light" size="sm" className="relative z-10 flex-none">
        {has ? t('jobs.cvBanner.edit') : t('jobs.cvBanner.build')}
      </ButtonLink>
      <Fa name="file-contract" className="pointer-events-none absolute -bottom-4 -right-3 text-[84px] text-white/10" />
    </section>
  );
}
