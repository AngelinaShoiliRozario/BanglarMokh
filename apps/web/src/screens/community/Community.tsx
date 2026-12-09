import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Segmented } from '@/components/ui/Chip';
import { Fa } from '@/components/ui/Fa';
import { IconLink } from '@/components/ui/IconButton';
import { useFriendRequests } from '@/lib/api/hooks/friends';
import { paths } from '@/lib/paths';
import { FriendsView } from '@/screens/friends/Friends';
import { GroupsView } from '@/screens/groups/Groups';

type View = 'friends' | 'groups';

/**
 * Community: Friends and Groups together in one place (one button of the bottom bar).
 * The open side lives in the address (?view=friends or ?view=groups), so "Back" and a shared link come to the same side.
 * Any other value, or none, opens Friends. The old addresses /friends and /groups forward here (see routes.tsx).
 */
export function Community() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requests = useFriendRequests();
  const pending = requests.data?.items.length ?? 0;

  const view: View = params.get('view') === 'groups' ? 'groups' : 'friends';
  // Each side has its own small parts in the address (Friends keeps ?tab=), so changing side starts the new side clean.
  const setView = (next: View) => setParams({ view: next }, { replace: true });

  return (
    <Screen className="bg-white">
      <header className="flex flex-none flex-col gap-3 px-4 pb-2.5 pt-3.5">
        <div className="flex h-11 items-center gap-2">
          <h1 className="m-0 flex-1 text-[28px] font-extrabold tracking-[-0.6px] text-ink">{t('shell.nav.community')}</h1>
          {view === 'friends' && (
            <IconLink to={paths.searchPeople} label={t('friends.searchPeople')} tone="tile">
              <Fa name="magnifying-glass" strokeWidth={2.2} className="text-xl" />
            </IconLink>
          )}
        </div>
        <Segmented
          label={t('community.switchLabel')}
          value={view}
          onChange={setView}
          options={[
            { id: 'friends', label: t('friends.title'), badge: pending, ariaLabel: t('community.friendsNew', { count: pending }) },
            { id: 'groups', label: t('groups.title') },
          ]}
        />
      </header>

      {view === 'friends' ? <FriendsView /> : <GroupsView />}
    </Screen>
  );
}
