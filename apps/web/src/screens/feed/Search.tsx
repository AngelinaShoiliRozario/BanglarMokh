import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { SearchField } from '@/components/ui/SearchField';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { TopBar } from '@/components/ui/TopBar';
import { useUserSearch } from '@/lib/api/hooks/users';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { useDebounced } from '@/lib/use-debounced';

/** Find people by name. The server needs at least 2 letters, so nobody can list everybody. */
export function Search() {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const [q, setQ] = useState('');
  const debounced = useDebounced(q.trim(), 300);
  const result = useUserSearch(debounced);
  const ready = debounced.length >= 2;
  const items = result.data?.items ?? [];

  return (
    <Screen className="bg-white">
      <TopBar title={t('feed.searchPage.title')} />
      <div className="flex-none px-3.5 py-3">
        <SearchField value={q} onChange={setQ} label={t('feed.searchPage.label')} placeholder={t('feed.searchPage.placeholder')} autoFocus />
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {!ready && <p className="m-0 px-4 py-8 text-center text-[14px] text-muted">{t('feed.searchPage.hint')}</p>}
        {ready && result.isPending && <Loading />}
        {ready && result.isError && <ErrorState error={result.error} onRetry={() => void result.refetch()} />}
        {ready && result.isSuccess && items.length === 0 && <EmptyState body={t('feed.searchPage.none')} />}
        <ul className="m-0 list-none p-0">
          {items.map((u) => (
            <li key={u.id}>
              <Link to={paths.profile(u.id, meId)} className="flex min-h-[60px] items-center gap-3 rounded-2xl px-2 py-2 active:bg-page">
                <Avatar user={u} size={46} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold">{u.name}</span>
                  {u.city && <span className="block truncate text-[13px] text-muted-2">{cityLabel(t, u.city)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </Screen>
  );
}
