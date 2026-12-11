import { checkTag } from '@banglarmokh/contracts/tags';
import type { jobCategories, serviceCategories } from '@banglarmokh/contracts/constants';
import { Hash, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { FilterPills } from '@/components/ui/Chip';
import { BackButton } from '@/components/ui/IconButton';
import { SearchField } from '@/components/ui/SearchField';
import { EmptyState } from '@/components/ui/States';
import { cn } from '@/lib/cn';
import { cityLabel } from '@/lib/format';
import { rememberSearch } from '@/lib/recent-searches';
import { useDebounced } from '@/lib/use-debounced';
import type { TFunction } from 'i18next';
import { FiltersSheet } from './FiltersSheet';
import { GroupResults, JobResults, PeopleResults, ServiceResults } from './ListResults';
import { PostResults } from './PostResults';
import { SearchHome } from './SearchHome';
import { TopResults } from './TopResults';
import {
  MAX_QUERY,
  activeFilters,
  cleanQuery,
  clearOne,
  filterPatch,
  isSearchable,
  isTagQuery,
  patchParams,
  readSearch,
  relevantFilters,
  type ActiveFilter,
  type FilterKey,
  type FilterTab,
  type PostSort,
  type PostType,
  type PostWhen,
  type SearchFilters,
  type SearchTab,
} from './searchState';

const FILTER_TABS: readonly SearchTab[] = ['posts', 'people', 'jobs', 'services'];
const isFilterTab = (tab: SearchTab): tab is FilterTab => FILTER_TABS.includes(tab);

/**
 * Search (Change 5): posts, people, groups, jobs and services in one place, and the page of a tag ("#room").
 *
 * What is typed goes to the address a moment after the last key, so Back, a reload and a shared link show the same result.
 * Recent searches stay on this phone only. Every result comes from the server, which only returns what this person is allowed to see.
 */
export function Search() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const state = readSearch(params);
  const { q } = state;

  const [text, setText] = useState(q);
  const [sheet, setSheet] = useState(false);
  /** The text last put into (or read from) the address. It tells our own address changes from the ones that come from outside. */
  const written = useRef(q);
  const debounced = useDebounced(cleanQuery(text), 300);

  // `setParams` is a new function every time the address changes. The effect below must NOT run for that reason: it would find the
  // old `debounced` text and write it over what Enter, a tap on a recent search, or the clear button had just put in the address.
  const setParamsRef = useRef(setParams);
  useEffect(() => {
    setParamsRef.current = setParams;
  });

  // What is typed goes to the address 300 ms after the last key. "replace": the history gets no new step for every letter.
  useEffect(() => {
    if (debounced === written.current) return;
    written.current = debounced;
    setParamsRef.current((p) => patchParams(p, { q: debounced || undefined }), { replace: true });
  }, [debounced]);

  // An address that changed from outside (a tag link, the Back button) goes into the box. Our own changes are skipped.
  useEffect(() => {
    if (q === written.current) return;
    written.current = q;
    setText(q);
  }, [q]);

  /** Search for this text now (Enter, or a tap on a recent search). */
  const commit = (value: string) => {
    const next = cleanQuery(value);
    written.current = next;
    setText(next);
    setParams((p) => patchParams(p, { q: next || undefined }), { replace: true });
    if (isSearchable(next)) rememberSearch(next);
  };

  const setTab = (tab: SearchTab) => setParams((p) => patchParams(p, { tab: tab === 'top' ? undefined : tab }), { replace: true });

  const searchable = isSearchable(q);
  const tagMode = isTagQuery(q);
  // A tag always shows posts.
  const tab: SearchTab = tagMode ? 'posts' : state.tab;
  const filters = relevantFilters(tab, state.filters);
  const active = activeFilters(tab, filters);
  const tag = tagMode ? checkTag(q) : null;

  const tabs: ReadonlyArray<{ id: SearchTab; label: string }> = (['top', 'posts', 'people', 'groups', 'jobs', 'services'] as const).map((id) => ({ id, label: t(`search.tabs.${id}`) }));

  return (
    <Screen className="bg-page">
      <header className="flex flex-none items-center gap-1.5 border-b border-slate-200 bg-white pb-2.5 pl-2 pr-3 pt-3">
        <BackButton fallback="/" />
        <form
          role="search"
          className="min-w-0 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            commit(text);
          }}
        >
          <SearchField
            value={text}
            onChange={(value) => {
              setText(value);
              if (value === '') commit('');
            }}
            label={t('search.label')}
            placeholder={t('search.placeholder')}
            autoFocus={q === ''}
            maxLength={MAX_QUERY}
          />
        </form>
      </header>
      <h1 className="sr-only-label">{t('search.title')}</h1>

      {searchable && !tagMode && (
        <div className="flex-none bg-white px-3 pb-2.5 pt-2">
          <FilterPills label={t('search.tabsLabel')} value={tab} onChange={setTab} options={tabs} pillClassName="h-[38px]" />
        </div>
      )}
      {searchable && isFilterTab(tab) && (
        <FilterBar
          tab={tab}
          spaced={tagMode}
          active={active}
          onOpen={() => setSheet(true)}
          onClear={(key: FilterKey) => setParams((p) => patchParams(p, clearOne(key)), { replace: true })}
        />
      )}

      <main
        className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto [&>*]:flex-none"
        // Opening a result is a sign that the search was useful: remember it (on this phone only).
        onClickCapture={() => {
          if (searchable) rememberSearch(q);
        }}
      >
        {!searchable ? (
          <SearchHome onPick={commit} />
        ) : tagMode ? (
          tag?.ok ? (
            <PostResults q={q} filters={filters} tagMode tagLabel={tag.label} />
          ) : (
            <EmptyState icon={<Hash size={30} aria-hidden="true" />} title={t('search.tag.notATag')} body={t('search.tag.notATagBody')} />
          )
        ) : tab === 'top' ? (
          <TopResults q={q} onSeeAll={setTab} />
        ) : tab === 'posts' ? (
          <PostResults q={q} filters={filters} tagMode={false} />
        ) : tab === 'people' ? (
          <PeopleResults q={q} filters={filters} />
        ) : tab === 'groups' ? (
          <GroupResults q={q} />
        ) : tab === 'jobs' ? (
          <JobResults q={q} filters={filters} />
        ) : (
          <ServiceResults q={q} filters={filters} />
        )}
      </main>

      {searchable && isFilterTab(tab) && (
        <FiltersSheet
          open={sheet}
          onClose={() => setSheet(false)}
          tab={tab}
          q={q}
          value={filters}
          onApply={(next) => setParams((p) => patchParams(p, filterPatch(tab, next)), { replace: true })}
        />
      )}
    </Screen>
  );
}

/** The row under the tabs: the Filters button, and one removable chip for every filter that is on. */
function FilterBar({
  tab,
  active,
  spaced,
  onOpen,
  onClear,
}: {
  tab: FilterTab;
  active: readonly ActiveFilter[];
  /** There is no row of tabs above (a tag page): leave a little room under the search box. */
  spaced: boolean;
  onOpen: () => void;
  onClear: (key: FilterKey) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('search.filters.activeLabel')} className={cn('no-scrollbar flex flex-none gap-2 overflow-x-auto bg-white px-3 pb-2.5', spaced && 'pt-2')}>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="inline-flex h-10 flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-3.5 text-sm font-bold text-ink hover:bg-slate-200"
      >
        <SlidersHorizontal size={16} strokeWidth={2.4} aria-hidden="true" />
        {active.length > 0 ? t('search.filters.buttonCount', { count: active.length }) : t('search.filters.button')}
      </button>
      {active.map((f) => {
        const what = chipLabel(t, tab, f);
        return (
          <button
            key={f.key}
            type="button"
            aria-label={t('search.filters.remove', { what })}
            onClick={() => onClear(f.key)}
            className="inline-flex h-10 flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-tint pl-3.5 pr-3 text-sm font-bold text-ptGreen-700"
          >
            {what}
            <X size={14} strokeWidth={2.6} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

/** The words on a chip: "Lisbon", "Photos", "At least 1000 € a month". */
function chipLabel(t: TFunction, tab: FilterTab, f: ActiveFilter): string {
  switch (f.key) {
    case 'city':
      return cityLabel(t, f.value);
    case 'type':
      return t(`search.filters.kinds.${f.value as PostType}`);
    case 'when':
      return t(`search.filters.whens.${f.value as PostWhen}`);
    case 'sort':
      return t(`search.filters.sorts.${f.value as PostSort}`);
    case 'category':
      return tab === 'jobs' ? t(`jobs.categories.${f.value as (typeof jobCategories)[number]}`) : t(`services.categories.${f.value as (typeof serviceCategories)[number]}`);
    case 'housing':
      return t('search.filters.housing');
    case 'pay':
      return t('search.filters.payChip', { amount: f.value });
  }
}

export type { SearchFilters };
