import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { Fa, type SolidIcon } from '@/components/ui/Fa';
import { useCounters } from '@/lib/api/hooks/counters';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';

/**
 * One button of the bar: an icon on top, a small label under it, at least 56px high. The five buttons share the width
 * equally, so they also fit a 320px phone. The chosen one is green with a soft green icon.
 * The labels are 10px on phones narrower than 360px, so the longest word ("Comunidade" in Portuguese) stays clear of its neighbour.
 */
const ITEM = 'relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-[3px] text-[10px] min-[360px]:text-[11px]';

interface TabProps {
  to: string;
  label: string;
  icon: SolidIcon;
  /** Only for Home: every address starts with "/", so Home must be chosen on the feed itself and nowhere else. */
  end?: boolean;
  /** Red number on the corner (unread chats). */
  badge?: number;
  /** Small red dot (something new). */
  dot?: boolean;
  /** What a screen reader says while a number or dot shows ("Jobs, something new"). The plain name stays part of it. */
  ariaLabel?: string;
}

function Tab({ to, label, icon, end, badge = 0, dot = false, ariaLabel }: TabProps) {
  return (
    <NavLink to={to} end={end} aria-label={ariaLabel} className={({ isActive }) => cn(ITEM, isActive ? 'font-extrabold text-ptGreen-600' : 'font-bold text-slate-600 hover:text-slate-900')}>
      {({ isActive }) => (
        <>
          <Fa name={icon} fill={isActive ? 'var(--color-brand-tint)' : 'none'} className="text-2xl" />
          <span className="whitespace-nowrap">{label}</span>
          {badge > 0 && (
            <span aria-hidden="true" className="absolute left-[calc(50%+3px)] top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-ptRed-500 px-1 text-[11px] font-extrabold leading-none text-white">
              {badge > 9 ? '9+' : badge}
            </span>
          )}
          {dot && <span aria-hidden="true" className="absolute left-[calc(50%+7px)] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-ptRed-500" />}
        </>
      )}
    </NavLink>
  );
}

/**
 * The one bar at the bottom: Home, Community (Friends and Groups together), Chat, Jobs and Services. There is no top tab bar any more.
 * Every number and dot comes from the server's counters for the logged-in person (see useCounters), and every button keeps its words.
 * The company portal has no bar (MainLayout leaves it out).
 */
export function BottomNav() {
  const { t } = useTranslation();
  const { data } = useCounters();
  const chats = data?.chats ?? 0;
  const requests = data?.friendRequests ?? 0;
  const jobs = (data?.jobs ?? 0) > 0;
  const services = (data?.services ?? 0) > 0;

  return (
    <nav aria-label={t('shell.nav.main')} className="relative z-30 flex h-[78px] flex-none items-center border-t border-slate-200 bg-white px-1 pb-3.5 pt-1.5">
      <Tab to={paths.home} end label={t('shell.nav.home')} icon="house" />
      <Tab to={paths.community} label={t('shell.nav.community')} icon="users" dot={requests > 0} ariaLabel={requests > 0 ? t('shell.nav.communityNew') : undefined} />
      <Tab to={paths.chats} label={t('shell.nav.chat')} icon="message-circle" badge={chats} ariaLabel={chats > 0 ? t('shell.nav.chatUnread', { count: chats }) : undefined} />
      <Tab to={paths.jobs} label={t('shell.nav.jobs')} icon="briefcase" dot={jobs} ariaLabel={jobs ? t('shell.nav.jobsNew') : undefined} />
      <Tab to={paths.services} label={t('shell.nav.services')} icon="screwdriver-wrench" dot={services} ariaLabel={services ? t('shell.nav.servicesNew') : undefined} />
    </nav>
  );
}
