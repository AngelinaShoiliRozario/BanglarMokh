import { cities, jobCategories, serviceCategories } from '@banglarmokh/contracts/constants';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Switch';
import { useResultCount, type CountRequest } from '@/lib/api/hooks/search';
import { cityLabel } from '@/lib/format';
import { NO_FILTERS, PAY_STEPS, relevantFilters, shownCount, toJobFilters, toPostFilters, toServiceFilters, type FilterTab, type PostSort, type PostType, type PostWhen, type SearchFilters } from './searchState';

interface FiltersSheetProps {
  open: boolean;
  onClose: () => void;
  tab: FilterTab;
  /** The text being searched (the "Show 42 posts" button counts the same search). */
  q: string;
  /** The filters that are on now. */
  value: SearchFilters;
  onApply: (next: SearchFilters) => void;
}

/**
 * The Filters pop-up. The person changes the choices, and the green button says how many results they would get ("Show 42 posts")
 * before anything changes on the page. Nothing is applied until that button is pressed.
 */
export function FiltersSheet({ open, onClose, tab, q, value, onApply }: FiltersSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('search.filters.title')}>
      <FiltersForm
        tab={tab}
        q={q}
        value={value}
        onApply={(next) => {
          onApply(next);
          onClose();
        }}
      />
    </Sheet>
  );
}

function FiltersForm({ tab, q, value, onApply }: Omit<FiltersSheetProps, 'open' | 'onClose'>) {
  const { t } = useTranslation();
  // The pop-up is drawn again every time it opens, so this always starts from the filters that are on now.
  const [draft, setDraft] = useState<SearchFilters>(() => relevantFilters(tab, value));
  const set = <K extends keyof SearchFilters>(key: K, next: SearchFilters[K]) => setDraft((d) => ({ ...d, [key]: next }));

  const request: CountRequest =
    tab === 'posts'
      ? { tab: 'posts', q, filters: toPostFilters(draft) }
      : tab === 'people'
        ? { tab: 'people', q, filters: draft.city ? { city: draft.city } : {} }
        : tab === 'jobs'
          ? { tab: 'jobs', q, filters: toJobFilters(draft) }
          : { tab: 'services', q, filters: toServiceFilters(draft) };
  const counted = useResultCount(request, true);
  const total = counted.data;
  const showLabel = total === undefined ? t('search.filters.showResults') : t(`search.filters.apply.${tab}`, { count: total, shown: shownCount(total) });

  return (
    <div className="flex flex-col gap-5 pt-1">
      <h3 className="m-0 pr-12 text-base font-bold text-slate-900" aria-hidden="true">
        {t('search.filters.title')}
      </h3>

      <Field label={t('search.filters.city')}>
        {(id) => (
          <select id={id} value={draft.city ?? ''} onChange={(e) => set('city', e.target.value || undefined)} className={SELECT}>
            <option value="">{t('search.filters.anyCity')}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {cityLabel(t, c)}
              </option>
            ))}
          </select>
        )}
      </Field>

      {tab === 'posts' && (
        <>
          <Group label={t('search.filters.kind')}>
            <FilterPills<PostType>
              label={t('search.filters.kind')}
              value={draft.type}
              onChange={(v) => set('type', v)}
              className="flex-wrap"
              pillClassName="h-11"
              options={[
                { id: 'all', label: t('search.filters.kinds.all') },
                { id: 'photos', label: t('search.filters.kinds.photos') },
                { id: 'videos', label: t('search.filters.kinds.videos') },
              ]}
            />
          </Group>
          <Group label={t('search.filters.when')}>
            <FilterPills<PostWhen>
              label={t('search.filters.when')}
              value={draft.when}
              onChange={(v) => set('when', v)}
              className="flex-wrap"
              pillClassName="h-11"
              options={[
                { id: 'any', label: t('search.filters.whens.any') },
                { id: 'today', label: t('search.filters.whens.today') },
                { id: 'week', label: t('search.filters.whens.week') },
                { id: 'month', label: t('search.filters.whens.month') },
              ]}
            />
          </Group>
          <Group label={t('search.filters.sort')}>
            <FilterPills<PostSort>
              label={t('search.filters.sort')}
              value={draft.sort}
              onChange={(v) => set('sort', v)}
              className="flex-wrap"
              pillClassName="h-11"
              options={[
                { id: 'newest', label: t('search.filters.sorts.newest') },
                { id: 'helpful', label: t('search.filters.sorts.helpful') },
              ]}
            />
          </Group>
        </>
      )}

      {tab === 'jobs' && (
        <>
          <Group label={t('search.filters.category')}>
            <FilterPills<string>
              label={t('search.filters.category')}
              value={draft.category ?? ''}
              onChange={(v) => set('category', v || undefined)}
              className="flex-wrap"
              pillClassName="h-11"
              options={[{ id: '', label: t('search.filters.anyCategory') }, ...jobCategories.map((c) => ({ id: c as string, label: t(`jobs.categories.${c}`) }))]}
            />
          </Group>
          {/* The whole row is the tap area (44 px high): the switch alone is only 32 px. A tap on the words flips the switch. */}
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="text-[15px] font-bold text-ink">{t('search.filters.housing')}</span>
            <Switch label={t('search.filters.housing')} checked={draft.housing} onChange={(v) => set('housing', v)} />
          </label>
          <Group label={t('search.filters.pay')}>
            <FilterPills<string>
              label={t('search.filters.pay')}
              value={draft.payMin === undefined ? '' : String(draft.payMin)}
              onChange={(v) => set('payMin', v === '' ? undefined : Number(v))}
              className="flex-wrap"
              pillClassName="h-11"
              options={[{ id: '', label: t('search.filters.anyPay') }, ...PAY_STEPS.map((n) => ({ id: String(n), label: t('search.filters.payOption', { amount: n }) }))]}
            />
          </Group>
        </>
      )}

      {tab === 'services' && (
        <Group label={t('search.filters.serviceCategory')}>
          <FilterPills<string>
            label={t('search.filters.serviceCategory')}
            value={draft.category ?? ''}
            onChange={(v) => set('category', v || undefined)}
            className="flex-wrap"
            pillClassName="h-11"
            options={[{ id: '', label: t('search.filters.anyCategory') }, ...serviceCategories.map((c) => ({ id: c as string, label: t(`services.categories.${c}`) }))]}
          />
        </Group>
      )}

      <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-line bg-white px-5 pb-1 pt-3">
        <Button variant="soft" size="lg" className="flex-none" onClick={() => setDraft(relevantFilters(tab, NO_FILTERS))}>
          {t('search.filters.clear')}
        </Button>
        <Button size="lg" className="min-w-0 flex-1" onClick={() => onApply(draft)}>
          {showLabel}
        </Button>
      </div>
    </div>
  );
}

const SELECT = 'h-12 w-full cursor-pointer rounded-xl bg-slate-100 px-3.5 text-[15px] font-bold text-ink focus:outline-hidden focus:ring-2 focus:ring-ptGreen-600/40';

/** A label with one control under it (the control gets the id the label points to). */
function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-extrabold text-muted">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

/** A heading with a group of buttons under it (the buttons carry the spoken name of the group). */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span aria-hidden="true" className="text-[13px] font-extrabold text-muted">
        {label}
      </span>
      {children}
    </div>
  );
}
