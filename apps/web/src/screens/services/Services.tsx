import type { Service } from '@banglarmokh/contracts';
import { serviceCategories } from '@banglarmokh/contracts/constants';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/Chip';
import { Fa, type SolidIcon } from '@/components/ui/Fa';
import { Note } from '@/components/ui/Note';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useServices } from '@/lib/api/hooks/services';
import { SERVICE_ICON } from '@/lib/marketplace';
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

  const pills: ReadonlyArray<{ id: Category; label: string; icon?: SolidIcon }> = [
    { id: '', label: t('services.categories.all') },
    ...serviceCategories.map((id) => ({ id, label: t(`services.categories.${id}`), icon: SERVICE_ICON[id] })),
  ];

  return (
    <Screen className="bg-page">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-6 pt-3 [&>*]:flex-none">
        <section className="flex flex-col gap-3 rounded-[20px] bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="m-0 text-base font-extrabold leading-snug text-ink">{t('services.header.title')}</h1>
              <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-muted">{t('services.header.sub')}</p>
            </div>
            <Button variant="danger" size="sm" className="flex-none" icon={<Fa name="plus" strokeWidth={2.4} className="text-base" />} onClick={() => setPosting(true)}>
              {t('services.header.post')}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-line-3 pt-3">
            <ButtonLink to={paths.bookings} variant="soft" size="sm" icon={<Fa name="calendar-check" strokeWidth={2.2} className="text-base" />}>
              {t('services.header.bookings')}
            </ButtonLink>
            <Button
              variant={mine ? 'primary' : 'soft'}
              size="sm"
              aria-pressed={mine}
              icon={<Fa name="screwdriver-wrench" strokeWidth={2.2} className="text-base" />}
              onClick={() => setMine((v) => !v)}
            >
              {t('services.header.mine')}
            </Button>
          </div>
        </section>

        <FilterPills
          label={t('services.categories.label')}
          value={category}
          onChange={setCategory}
          options={pills}
          pillClassName="h-[38px]"
          idleClassName="bg-white text-slate-900 hover:bg-slate-50"
        />

        {category === 'legal' && <Note icon="triangle-exclamation">{t('services.legalNote')}</Note>}

        {services.isPending && (
          <div className="flex flex-col gap-3" role="status" aria-busy="true">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-40 rounded-[20px]" />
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
          <Button variant="soft" size="lg" full loading={services.isFetchingNextPage} onClick={() => void services.fetchNextPage()}>
            {t('services.showMore')}
          </Button>
        )}
      </main>

      <PostServiceSheet open={posting} onClose={() => setPosting(false)} />
      <BookSheet service={booking} onClose={() => setBooking(null)} />
    </Screen>
  );
}
