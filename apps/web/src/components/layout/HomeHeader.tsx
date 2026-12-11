import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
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

interface HomeHeaderProps {
  /** Fold the whole header away, because the person is scrolling down. It comes back as soon as they scroll up. */
  hidden?: boolean;
}

/**
 * The top of the home screen (feed, Jobs and Services): one thin row with the logo and name, and the search, bell and profile buttons.
 * The three tabs that used to sit under it are gone; Home, Community, Chat, Jobs and Services are in the bottom bar now.
 * The row folds away while the person scrolls down and comes back when they scroll up, which gives the screen about 55px more room for posts.
 */
export function HomeHeader({ hidden = false }: HomeHeaderProps) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const { data } = useCounters();
  const unread = data?.notifications ?? 0;

  return (
    /*
      The header folds to zero height (a grid row that goes from 1fr to 0fr), so no empty strip is left at the top.
      The box that cuts the row off has no border or padding of its own: a border can never be thinner than 1px, so the thin line
      under the row is drawn on the header inside it, and it is cut off together with the row. While folded, Tab and
      screen readers skip the buttons (inert); the person gets them back by scrolling up.
    */
    <div
      inert={hidden}
      className={cn(
        'relative z-30 grid flex-none transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
        hidden ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <header className="border-b border-slate-200 bg-white">
          <div className="flex h-[60px] items-center gap-1 px-3 min-[340px]:gap-1.5 min-[340px]:px-4 min-[380px]:gap-2">
            <Link to={paths.home} aria-label={t('shell.header.home')} className="flex min-w-0 flex-1 items-center gap-2">
              <Logo height={30} />
              <span className="truncate text-lg font-extrabold tracking-[-0.7px] min-[340px]:text-xl min-[380px]:text-[23px]">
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
        </header>
      </div>
    </div>
  );
}
