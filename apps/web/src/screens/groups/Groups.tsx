import type { Group } from '@banglarmokh/contracts';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MarkAvatar } from '@/components/ui/Avatar';
import { Screen } from '@/components/layout/Screen';
import { FilterPills } from '@/components/ui/Chip';
import { SearchField } from '@/components/ui/SearchField';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useGroups, useToggleGroup, type GroupFilter } from '@/lib/api/hooks/groups';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { groupMeta, groupName } from '@/lib/groups';
import { paths } from '@/lib/paths';
import { useDebounced } from '@/lib/use-debounced';

/** Screen 10: city and topic groups. Joining a group lets you read and write posts in it. */
export function Groups() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<GroupFilter>('all');
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim(), 300);
  const result = useGroups(filter, search);
  const toggle = useToggleGroup();

  const items = result.data?.items ?? [];
  const cities = items.filter((g) => g.kind !== 'topic');
  const topics = items.filter((g) => g.kind === 'topic');
  const sections = [
    { id: 'city', title: t('groups.byCity'), items: cities },
    { id: 'topic', title: t('groups.byTopic'), items: topics },
  ].filter((s) => s.items.length > 0);

  const onToggle = (g: Group) =>
    toggle.mutate(
      { id: g.id, joined: g.joined },
      { onError: (e) => toast.error(errorText(e)) },
    );

  return (
    <Screen className="bg-white">
      <header className="flex flex-none flex-col gap-2.5 border-b border-slate-100 p-3.5">
        <h1 className="m-0 text-base font-extrabold text-slate-900">{t('groups.title')}</h1>
        <SearchField value={q} onChange={setQ} label={t('groups.searchLabel')} placeholder={t('groups.search')} />
        <FilterPills
          label={t('groups.filtersLabel')}
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'all', label: t('groups.filters.all') },
            { id: 'mine', label: t('groups.filters.mine') },
            { id: 'city', label: t('groups.filters.city') },
            { id: 'topic', label: t('groups.filters.topic') },
          ]}
        />
      </header>

      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3.5 [&>*]:flex-none">
        <p className="m-0 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-relaxed text-slate-700">
          <ShieldCheck size={18} className="flex-none text-ptGreen-600" aria-hidden="true" />
          {t('groups.moderators')}
        </p>

        {result.isPending && <Loading />}
        {result.isError && <ErrorState error={result.error} onRetry={() => void result.refetch()} />}
        {result.isSuccess && items.length === 0 && <EmptyState body={filter === 'mine' && !search ? t('groups.emptyMine') : t('groups.empty')} />}

        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`g-${section.id}`} className="flex flex-col gap-2.5">
            <h2 id={`g-${section.id}`} className="m-0 pt-2 text-xs font-extrabold uppercase tracking-wide text-slate-600">
              {section.title}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {section.items.map((g) => (
                <li key={g.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                  <Link to={paths.group(g.id)} className="flex min-w-0 flex-1 items-center gap-3">
                    <MarkAvatar mark={g.mark} tone={g.tone} size={48} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-bold text-slate-900">{groupName(t, g)}</span>
                      <span className="truncate text-[11px] text-slate-500">{groupMeta(t, g)}</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-pressed={g.joined}
                    aria-label={g.joined ? t('groups.leaveLabel', { name: groupName(t, g) }) : t('groups.joinLabel', { name: groupName(t, g) })}
                    onClick={() => onToggle(g)}
                    className={cn('flex-none rounded-lg px-3 py-1.5 text-[11px] font-bold transition', g.joined ? 'border border-ptGreen-600 bg-white text-ptGreen-700 hover:bg-emerald-50' : 'bg-ptGreen-600 text-white hover:bg-ptGreen-700')}
                  >
                    {g.joined ? t('groups.joined') : t('groups.join')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </Screen>
  );
}
