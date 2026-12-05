import type { Job } from '@banglarmokh/contracts';
import { cities, jobCategories } from '@banglarmokh/contracts/constants';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Fa } from '@/components/ui/Fa';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useCv, useJobs } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { cityLabel } from '@/lib/format';
import { JOB_EMOJI } from '@/lib/marketplace';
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

  const chips: ReadonlyArray<{ id: Category; label: string }> = [
    { id: '', label: t('jobs.categories.all') },
    ...jobCategories.map((id) => ({ id, label: t(`jobs.categories.${id}`) })),
  ];

  return (
    <Screen className="bg-slate-100">
      <main className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-3 pb-6">
        <h1 className="sr-only-label">{t('jobs.title')}</h1>
        <CvBanner />

        <section aria-label={t('jobs.filters.label')} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <label htmlFor="jobs-search" className="sr-only-label">
                {t('jobs.filters.searchLabel')}
              </label>
              <Fa name="magnifying-glass" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500" />
              <input
                id="jobs-search"
                type="search"
                value={text}
                maxLength={40}
                autoComplete="off"
                placeholder={t('jobs.filters.searchPlaceholder')}
                onChange={(e) => setText(e.target.value)}
                className="w-full rounded-xl bg-slate-100 py-2 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-500 focus:outline-hidden focus:ring-1 focus:ring-ptGreen-600 [&::-webkit-search-cancel-button]:hidden"
              />
            </div>
            <label htmlFor="jobs-city" className="sr-only-label">
              {t('jobs.filters.cityLabel')}
            </label>
            <select
              id="jobs-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-xl bg-slate-100 px-2.5 py-2 text-xs font-bold text-slate-700 focus:outline-hidden focus:ring-1 focus:ring-ptGreen-600"
            >
              <option value="">{`📍 ${t('jobs.filters.allCities')}`}</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {cityLabel(t, c)}
                </option>
              ))}
            </select>
          </div>

          <div role="group" aria-label={t('jobs.filters.industryLabel')} className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {chips.map((chip) => {
              const on = chip.id === category;
              return (
                <button
                  key={chip.id || 'all'}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCategory(chip.id)}
                  className={cn('shrink-0 rounded-lg px-3 py-1 text-[11px]', on ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 font-semibold text-slate-600')}
                >
                  {chip.id && (
                    <span aria-hidden="true">{JOB_EMOJI[chip.id]} </span>
                  )}
                  {chip.label}
                </button>
              );
            })}
          </div>
        </section>

        {jobs.isPending && (
          <div className="space-y-3" role="status" aria-busy="true">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-44 rounded-2xl" />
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
          <button
            type="button"
            disabled={jobs.isFetchingNextPage}
            onClick={() => void jobs.fetchNextPage()}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {t('jobs.showMore')}
          </button>
        )}
      </main>

      <ApplySheet job={applying} onClose={() => setApplying(null)} />
    </Screen>
  );
}

/** The green banner at the top of Jobs: it leads to the CV builder on the CV/Profile tab. */
function CvBanner() {
  const { t } = useTranslation();
  const cv = useCv();
  const has = Boolean(cv.data?.cv);
  return (
    <section className="relative overflow-hidden rounded-2xl bg-linear-to-r from-ptGreen-700 to-ptGreen-600 p-3.5 text-white shadow-md">
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="mb-1 inline-block rounded-sm bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">{t('jobs.cvBanner.tag')}</span>
          <h2 className="m-0 text-sm font-bold leading-snug">{t('jobs.cvBanner.title')}</h2>
          <p className="m-0 mt-0.5 text-[11px] text-emerald-100">{has ? t('jobs.cvBanner.subReady') : t('jobs.cvBanner.subEmpty')}</p>
        </div>
        <Link to={paths.cv} className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-bold text-ptGreen-700 shadow-sm transition hover:bg-emerald-50 active:scale-95">
          {has ? t('jobs.cvBanner.edit') : t('jobs.cvBanner.build')}
        </Link>
      </div>
      <Fa name="file-contract" className="pointer-events-none absolute -bottom-3 -right-2 text-6xl text-white/10" />
    </section>
  );
}
