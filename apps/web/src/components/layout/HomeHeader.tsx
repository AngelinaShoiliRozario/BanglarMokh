import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { brand } from '@/brand';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { Logo } from '@/components/ui/Logo';
import { useCounters } from '@/lib/api/hooks/counters';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

/** The round 44px buttons of the header (a little smaller, 40px, on very narrow phones so the name still fits). */
const ROUND = 'relative flex h-10 w-10 flex-none items-center justify-center rounded-full bg-slate-100 text-lg text-slate-900 transition hover:bg-slate-200 min-[380px]:h-11 min-[380px]:w-11';

type Tab = 'community' | 'jobs' | 'services';

function currentTab(pathname: string): Tab {
  if (pathname.startsWith(paths.jobs) || pathname.startsWith(paths.company)) return 'jobs';
  if (pathname.startsWith(paths.services)) return 'services';
  return 'community';
}

interface HomeHeaderProps {
  /** Fold the three tabs away, because the person is scrolling down. The row with the logo always stays. */
  tabsHidden?: boolean;
}

/**
 * The top of the home screen (Culture bg design): the logo and name, the search, bell and profile buttons,
 * and under them the three tabs Community, Jobs and Services.
 * It is kept tight (8px above and below) so the screen keeps more room for posts, and the tabs fold away while you scroll down.
 */
export function HomeHeader({ tabsHidden = false }: HomeHeaderProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const me = useSession((s) => s.me);
  const { data } = useCounters();
  const unread = data?.notifications ?? 0;
  const tab = currentTab(pathname);

  const tabs: { id: Tab; to: string; label: string; fresh: boolean; freshLabel?: string }[] = [
    { id: 'community', to: paths.home, label: t('shell.tabs.community'), fresh: false },
    { id: 'jobs', to: paths.jobs, label: t('shell.nav.jobs'), fresh: (data?.jobs ?? 0) > 0, freshLabel: t('shell.nav.jobsNew') },
    { id: 'services', to: paths.services, label: t('shell.nav.services'), fresh: (data?.services ?? 0) > 0, freshLabel: t('shell.nav.servicesNew') },
  ];

  return (
    <header className="relative z-30 flex flex-none flex-col border-b border-slate-200 bg-white px-4 pb-2 pt-2">
      <div className="flex h-11 items-center gap-1.5 min-[380px]:gap-2">
        <Link to={paths.home} aria-label={t('shell.header.home')} className="flex min-w-0 flex-1 items-center gap-2">
          <Logo height={30} />
          <span className="truncate text-xl font-extrabold tracking-[-0.7px] min-[380px]:text-[23px]">
            <span className="text-logo-green">{brand.wordmark[0]}</span>
            <span className="text-logo-red">{brand.wordmark[1]}</span>
          </span>
        </Link>
        <Link to={paths.search} aria-label={t('shell.header.search')} className={ROUND}>
          <Fa name="magnifying-glass" strokeWidth={2.2} />
        </Link>
        <Link to={paths.notifications} aria-label={unread > 0 ? t('shell.header.notificationsNew', { count: unread }) : t('shell.header.notifications')} className={ROUND}>
          <Fa name="bell" strokeWidth={2.2} />
          {unread > 0 && (
            <span aria-hidden="true" className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-ptRed-500 px-1 text-[11px] font-extrabold leading-none text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Link>
        {me && (
          <Link to={paths.myProfile} aria-label={t('shell.header.profile')} className="flex-none rounded-full">
            <Avatar user={me} size={44} />
          </Link>
        )}
      </div>

      {/*
        The tabs fold to zero height (a grid row that goes from 1fr to 0fr), so no empty strip is left under the logo row.
        Only this row moves; the logo row never does. The padding/negative-margin pair on the sides and the bottom gives the keyboard
        focus ring room inside the box that cuts off the folding row. While folded, Tab and screen readers skip the tabs (inert).
      */}
      <div
        inert={tabsHidden}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          tabsHidden ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
        )}
      >
        <div className="-mx-1.5 -mb-1.5 min-h-0 overflow-hidden px-1.5 pb-1.5">
          <nav aria-label={t('shell.tabs.label')} className="mt-2 flex gap-1 rounded-[14px] bg-slate-100 p-[3px]">
            {tabs.map((item) => {
              const on = item.id === tab;
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  aria-current={on ? 'page' : undefined}
                  aria-label={item.fresh ? item.freshLabel : undefined}
                  className={cn('relative flex h-10 flex-1 items-center justify-center rounded-[11px] text-sm transition-colors', on ? 'bg-white font-extrabold text-ptGreen-600 shadow-pop' : 'font-bold text-slate-600 hover:text-slate-900')}
                >
                  {item.label}
                  {item.fresh && <span aria-hidden="true" className="absolute right-3 top-2.5 h-2 w-2 rounded-full bg-ptRed-500" />}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
}
