import type { Service } from '@banglarmokh/contracts';
import { serviceCategories } from '@banglarmokh/contracts/constants';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Fa } from '@/components/ui/Fa';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useServices } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { SERVICE_EMOJI } from '@/lib/marketplace';
import { paths } from '@/lib/paths';
import { BookSheet } from './BookSheet';
import { PostServiceSheet } from './PostServiceSheet';
import { ServiceCard } from './ServiceCard';

type Category = (typeof serviceCategories)[number] | '';

/** Services tab: find a skilled worker, book them, or list your own service. */
export function Services() {
  const { t } = useTranslation();
  const [category, setCategory] = useState<Category>('');
  const [mine, setMine] = useState(false);
  const [posting, setPosting] = useState(false);
  const [booking, setBooking] = useState<Service | null>(null);

  const services = useServices({ category: category || undefined, scope: mine ? 'mine' : 'all' });
  const items = services.data?.pages.flatMap((p) => p.items) ?? [];

  const pills: ReadonlyArray<{ id: Category; label: string }> = [
    { id: '', label: t('services.categories.all') },
    ...serviceCategories.map((id) => ({ id, label: t(`services.categories.${id}`) })),
  ];

  return (
    <Screen className="bg-slate-100">
      <main className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-3 pb-6">
        <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="m-0 text-sm font-extrabold text-slate-900">{t('services.header.title')}</h1>
              <p className="m-0 mt-0.5 text-[11px] text-slate-500">{t('services.header.sub')}</p>
            </div>
            <button
              type="button"
              onClick={() => setPosting(true)}
              className="flex shrink-0 items-center gap-1 rounded-xl bg-ptRed-500 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-ptRed-600"
            >
              <Fa name="plus" />
              {t('services.header.post')}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2.5 text-[11px] font-bold">
            <Link to={paths.bookings} className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-700 transition hover:bg-slate-200">
              <Fa name="calendar-check" />
              {t('services.header.bookings')}
            </Link>
            <button
              type="button"
              aria-pressed={mine}
              onClick={() => setMine((v) => !v)}
              className={cn('flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition', mine ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}
            >
              <Fa name="screwdriver-wrench" />
              {t('services.header.mine')}
            </button>
          </div>
        </section>

        <div role="group" aria-label={t('services.categories.label')} className="no-scrollbar flex gap-2 overflow-x-auto">
          {pills.map((pill) => {
            const on = pill.id === category;
            return (
              <button
                key={pill.id || 'all'}
                type="button"
                aria-pressed={on}
                onClick={() => setCategory(pill.id)}
                className={cn('shrink-0 rounded-xl px-3 py-1.5 text-xs', on ? 'bg-ptGreen-600 font-bold text-white' : 'border border-slate-200 bg-white font-semibold text-slate-600')}
              >
                {pill.id && <span aria-hidden="true">{SERVICE_EMOJI[pill.id]} </span>}
                {pill.label}
              </button>
            );
          })}
        </div>

        {category === 'legal' && (
          <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold leading-snug text-amber-900">
            <Fa name="triangle-exclamation" className="mt-0.5 flex-none text-amber-600" />
            <span>{t('services.legalNote')}</span>
          </p>
        )}

        {services.isPending && (
          <div className="space-y-3" role="status" aria-busy="true">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-40 rounded-2xl" />
            ))}
          </div>
        )}
        {services.isError && <ErrorState error={services.error} onRetry={() => void services.refetch()} />}
        {services.data && items.length === 0 && (
          <EmptyState icon={<Fa name="screwdriver-wrench" className="text-2xl" />} body={mine ? t('services.emptyMine') : t('services.empty')} />
        )}
        {items.map((s) => (
          <ServiceCard key={s.id} service={s} onBook={setBooking} />
        ))}
        {services.hasNextPage && (
          <button
            type="button"
            disabled={services.isFetchingNextPage}
            onClick={() => void services.fetchNextPage()}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {t('services.showMore')}
          </button>
        )}
      </main>

      <PostServiceSheet open={posting} onClose={() => setPosting(false)} />
      <BookSheet service={booking} onClose={() => setBooking(null)} />
    </Screen>
  );
}
