import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { Fa, type SolidIcon } from '@/components/ui/Fa';
import { useCounters } from '@/lib/api/hooks/counters';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';

interface ItemProps {
  to: string;
  label: string;
  icon: SolidIcon;
  end?: boolean;
  /** Red number on the corner (unread chats). */
  badge?: number;
  /** Small red dot (something new in Jobs or Services). */
  dot?: boolean;
  ariaLabel?: string;
}

function Item({ to, label, icon, end, badge = 0, dot = false, ariaLabel }: ItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      aria-label={ariaLabel}
      className={({ isActive }) =>
        cn('relative flex flex-col items-center gap-1', isActive ? 'font-bold text-ptGreen-600' : 'font-medium text-slate-500 hover:text-slate-600')
      }
    >
      <Fa name={icon} className="text-lg" />
      <span className="text-[10px]">{label}</span>
      {dot && <span aria-hidden="true" className="absolute right-5 top-0 h-2 w-2 rounded-full bg-ptRed-500" />}
      {badge > 0 && (
        <span aria-hidden="true" className="absolute -top-1 right-3 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ptRed-500 px-1 text-[9px] font-bold text-white">
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </NavLink>
  );
}

/**
 * The five-button bar at the bottom: Home, Jobs, Services, Chat, CV/Profile (as in the design).
 * Inactive labels use slate-500 (the design has slate-400): slate-400 on white is too faint to read for many people.
 */
export function BottomNav() {
  const { t } = useTranslation();
  const { data } = useCounters();
  const chats = data?.chats ?? 0;
  const jobs = data?.jobs ?? 0;
  const services = data?.services ?? 0;

  return (
    <nav
      aria-label={t('shell.nav.main')}
      className="relative z-30 grid flex-none grid-cols-5 items-center border-t border-slate-200 bg-white px-2 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]"
    >
      <Item to={paths.home} end label={t('shell.nav.home')} icon="house" />
      <Item to={paths.jobs} label={t('shell.nav.jobs')} icon="briefcase" dot={jobs > 0} ariaLabel={jobs > 0 ? t('shell.nav.jobsNew') : undefined} />
      <Item to={paths.services} label={t('shell.nav.services')} icon="screwdriver-wrench" dot={services > 0} ariaLabel={services > 0 ? t('shell.nav.servicesNew') : undefined} />
      <Item to={paths.chats} label={t('shell.nav.chat')} icon="comment-dots" badge={chats} ariaLabel={chats > 0 ? t('shell.nav.chatUnread', { count: chats }) : undefined} />
      <Item to="/profile" label={t('shell.nav.profile')} icon="id-card" />
    </nav>
  );
}
