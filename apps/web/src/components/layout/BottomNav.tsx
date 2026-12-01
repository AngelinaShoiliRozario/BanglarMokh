import { House, MessageCircle, Plus, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';
import { useCounters } from '@/lib/api/hooks/counters';

interface ItemProps {
  to: string;
  label: string;
  Icon: LucideIcon;
  end?: boolean;
  badge?: number;
  dot?: boolean;
  ariaLabel?: string;
}

function Item({ to, label, Icon, end, badge = 0, dot = false, ariaLabel }: ItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      aria-label={ariaLabel}
      className={({ isActive }) =>
        cn('relative flex h-14 w-[66px] flex-col items-center justify-center gap-[3px] text-[11px]', isActive ? 'font-extrabold text-brand' : 'font-bold text-muted')
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={24} strokeWidth={2} aria-hidden="true" className={cn(isActive && to === '/' && 'fill-brand-tint')} />
          {label}
          {badge > 0 && (
            <span aria-hidden="true" className="absolute left-9 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-danger px-1 text-[11px] font-extrabold text-white">
              {badge > 9 ? '9+' : badge}
            </span>
          )}
          {dot && <span aria-hidden="true" className="absolute left-10 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-danger" />}
        </>
      )}
    </NavLink>
  );
}

/** The five-button bar at the bottom of the main screens. */
export function BottomNav() {
  const { t } = useTranslation();
  const { data } = useCounters();
  const chats = data?.chats ?? 0;
  const requests = data?.friendRequests ?? 0;

  return (
    <nav aria-label={t('shell.nav.main')} className="flex h-[78px] flex-none items-center justify-around border-t border-line bg-white px-1.5 pb-3.5 pt-1.5">
      <Item to="/" end label={t('shell.nav.home')} Icon={House} />
      <Item to="/groups" label={t('shell.nav.groups')} Icon={Users} />
      <NavLink to="/post/new" aria-label={t('shell.nav.addPost')} className="flex h-[60px] w-[66px] flex-col items-center justify-center gap-[3px] text-[11px] font-extrabold text-brand">
        <span className="flex h-9 w-[46px] items-center justify-center rounded-[14px] bg-brand">
          <Plus size={22} strokeWidth={2.8} className="text-white" aria-hidden="true" />
        </span>
        {t('shell.nav.post')}
      </NavLink>
      <Item to="/chats" label={t('shell.nav.chats')} Icon={MessageCircle} badge={chats} ariaLabel={chats > 0 ? t('shell.nav.chatsUnread', { count: chats }) : undefined} />
      <Item to="/friends" label={t('shell.nav.friends')} Icon={UserPlus} dot={requests > 0} ariaLabel={requests > 0 ? t('shell.nav.friendsNew') : undefined} />
    </nav>
  );
}
