import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';
import { Fa, type SolidIcon } from '@/components/ui/Fa';
import { useCounters } from '@/lib/api/hooks/counters';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';

/** The 66 x 56 button of the bar: an icon on top, a small label under it. The chosen one is green with a soft green icon. */
const ITEM = 'relative flex h-14 w-[66px] flex-col items-center justify-center gap-[3px] text-[11px]';

interface TabProps {
  to: string;
  label: string;
  icon: SolidIcon;
  /** Home matches several addresses (the feed, Jobs and Services are tabs of the same home screen), so it says itself if it is chosen. */
  active?: boolean;
  /** Red number on the corner (unread chats). */
  badge?: number;
  /** Small red dot (new friend requests). */
  dot?: boolean;
  ariaLabel?: string;
}

function Tab({ to, label, icon, active, badge = 0, dot = false, ariaLabel }: TabProps) {
  const look = (on: boolean): { className: string; body: ReactNode } => ({
    className: cn(ITEM, on ? 'font-extrabold text-ptGreen-600' : 'font-bold text-slate-600 hover:text-slate-900'),
    body: (
      <>
        <Fa name={icon} fill={on ? 'var(--color-brand-tint)' : 'none'} className="text-2xl" />
        {label}
        {badge > 0 && (
          <span aria-hidden="true" className="absolute left-9 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-ptRed-500 px-1 text-[11px] font-extrabold leading-none text-white">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
        {dot && <span aria-hidden="true" className="absolute left-10 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-ptRed-500" />}
      </>
    ),
  });
  // Home says by itself whether it is chosen; the others follow the address (a page inside the tab keeps the tab chosen).
  if (active !== undefined) {
    const { className, body } = look(active);
    return (
      <Link to={to} aria-current={active ? 'page' : undefined} aria-label={ariaLabel} className={className}>
        {body}
      </Link>
    );
  }
  return (
    <NavLink to={to} aria-label={ariaLabel} className={({ isActive }) => look(isActive).className}>
      {({ isActive }) => look(isActive).body}
    </NavLink>
  );
}

/**
 * The five-button bar at the bottom (Culture bg design): Home, Groups, a big green Post button, Chat and Friends.
 * Jobs and Services are not here: they are the two other tabs at the top of the home screen.
 */
export function BottomNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { data } = useCounters();
  const chats = data?.chats ?? 0;
  const requests = data?.friendRequests ?? 0;
  // The feed, Jobs, Services and the company portal all belong to the home screen.
  const home = pathname === paths.home || pathname.startsWith(paths.jobs) || pathname.startsWith(paths.services) || pathname.startsWith(paths.company);

  return (
    <nav aria-label={t('shell.nav.main')} className="relative z-30 flex h-[78px] flex-none items-center justify-around border-t border-slate-200 bg-white px-1.5 pb-3.5 pt-1.5">
      <Tab to={paths.home} label={t('shell.nav.home')} icon="house" active={home} />
      <Tab to={paths.groups} label={t('shell.nav.groups')} icon="users" />
      <Link to={paths.newPost()} aria-label={t('shell.nav.addPost')} className="flex h-[60px] w-[66px] flex-col items-center justify-center gap-[3px] text-[11px] font-extrabold text-ptGreen-600">
        <span className="flex h-9 w-[46px] items-center justify-center rounded-[14px] bg-ptGreen-600 text-[22px] text-white">
          <Fa name="plus" strokeWidth={2.8} />
        </span>
        {t('shell.nav.post')}
      </Link>
      <Tab to={paths.chats} label={t('shell.nav.chat')} icon="message-circle" badge={chats} ariaLabel={chats > 0 ? t('shell.nav.chatUnread', { count: chats }) : undefined} />
      <Tab to={paths.friends} label={t('shell.nav.friends')} icon="user-plus" dot={requests > 0} ariaLabel={requests > 0 ? t('shell.nav.friendsNew') : undefined} />
    </nav>
  );
}
