import type { Group } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MarkAvatar } from '@/components/ui/Avatar';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/Chip';
import { Fa } from '@/components/ui/Fa';
import { SearchField } from '@/components/ui/SearchField';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useGroups, useToggleGroup, type GroupFilter } from '@/lib/api/hooks/groups';
import { errorText } from '@/lib/error-text';
import { groupMeta, groupName, groupTone } from '@/lib/groups';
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
      <header className="flex flex-none flex-col gap-3 px-4 pb-2.5 pt-3.5">
        <div className="flex h-11 items-center gap-2">
          <h1 className="m-0 flex-1 text-[28px] font-extrabold tracking-[-0.6px] text-ink">{t('groups.title')}</h1>
        </div>
        <SearchField value={q} onChange={setQ} label={t('groups.searchLabel')} placeholder={t('groups.search')} />
        <FilterPills
          label={t('groups.filtersLabel')}
          value={filter}
          onChange={setFilter}
          pillClassName="h-[38px]"
          options={[
            { id: 'all', label: t('groups.filters.all') },
            { id: 'mine', label: t('groups.filters.mine') },
            { id: 'city', label: t('groups.filters.city') },
            { id: 'topic', label: t('groups.filters.topic') },
          ]}
        />
      </header>

      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 pb-4 [&>*]:flex-none">
        <p className="m-0 flex items-center gap-2.5 rounded-[14px] bg-brand-tint px-3.5 py-3 text-[13px] leading-[19px] text-ink-green">
          <Fa name="shield" strokeWidth={2.2} className="flex-none text-xl text-ptGreen-600" />
          {t('groups.moderators')}
        </p>

        {result.isPending && <Loading />}
        {result.isError && <ErrorState error={result.error} onRetry={() => void result.refetch()} />}
        {result.isSuccess && items.length === 0 && <EmptyState body={filter === 'mine' && !search ? t('groups.emptyMine') : t('groups.empty')} />}

        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`g-${section.id}`} className="flex flex-col gap-2.5">
            <h2 id={`g-${section.id}`} className="m-0 pt-2 text-[13px] font-extrabold text-muted">
              {section.title}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {section.items.map((g) => (
                <li key={g.id} className="flex items-center gap-3 rounded-[18px] border border-line bg-white p-2.5">
                  <Link to={paths.group(g.id)} className="flex min-w-0 flex-1 items-center gap-3">
                    <MarkAvatar mark={g.mark} tone={groupTone(g)} size={52} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-extrabold text-ink">{groupName(t, g)}</span>
                      <span className="truncate text-xs text-muted">{groupMeta(t, g)}</span>
                    </span>
                  </Link>
                  <Button
                    variant={g.joined ? 'outline' : 'primary'}
                    size="chip"
                    className="h-[38px] px-3.5"
                    aria-pressed={g.joined}
                    aria-label={g.joined ? t('groups.leaveLabel', { name: groupName(t, g) }) : t('groups.joinLabel', { name: groupName(t, g) })}
                    onClick={() => onToggle(g)}
                  >
                    {g.joined ? t('groups.joined') : t('groups.join')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </Screen>
  );
}
