import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { brand } from '@/brand';
import { Fa } from '@/components/ui/Fa';
import { Logo } from '@/components/ui/Logo';
import { currentLang, LANG_NAMES, setLang, type Lang } from '@/i18n';
import { useCounters } from '@/lib/api/hooks/counters';
import { useMarkAllRead, useMarkRead, useNotifications } from '@/lib/api/hooks/notifications';
import { useUpdateMe } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { relativeTime } from '@/lib/format';
import { NOTIFICATION_LOOK, notificationHref, notificationText, notificationWho } from '@/lib/notification-info';
import { paths } from '@/lib/paths';

/** The order of the language button: English, then Bangla, then Portuguese, then English again. */
const LANG_CYCLE: readonly Lang[] = ['en', 'bn', 'pt'];

/** Round 32px button of the header (design: w-8 h-8 on slate-100). */
const ROUND = 'relative flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200';

/** Small round number on the corner of a round header button. */
function Count({ value, className }: { value: number; className: string }) {
  if (value <= 0) return null;
  return (
    <span aria-hidden="true" className={cn('absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white ring-2 ring-white', className)}>
      {value > 9 ? '9+' : value}
    </span>
  );
}

/** The white bar at the top: logo, language button, the bell with its short list, and the messages button. */
export function AppHeader() {
  const { t } = useTranslation();
  const { data } = useCounters();
  const updateMe = useUpdateMe();

  // The button shows the language it will switch to, written in that language (like the design: "বাংলা").
  const now = currentLang();
  const next = LANG_CYCLE[(LANG_CYCLE.indexOf(now) + 1) % LANG_CYCLE.length] ?? 'en';
  const switchLang = () => {
    setLang(next);
    // Saved on the account too, so the same language opens on the next device. A failure here is not important.
    updateMe.mutate({ uiLang: next });
  };

  const chats = data?.chats ?? 0;

  return (
    <header className="relative z-30 flex flex-none items-center justify-between border-b border-slate-200 bg-white px-3.5 pb-2.5 pt-2.5 shadow-sm">
      <Link to={paths.home} aria-label={t('shell.header.home')} className="flex items-center gap-2">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
          <Logo height={20} />
        </span>
        <span className="block">
          <span className="block text-lg font-extrabold leading-tight tracking-tight text-slate-900">
            <span className="text-logo-green">{brand.wordmark[0]}</span>
            <span className="text-logo-red">{brand.wordmark[1]}</span>
          </span>
          <span className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
            <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {t('shell.header.location')}
          </span>
        </span>
      </Link>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          lang={next}
          aria-label={t('shell.header.language', { name: LANG_NAMES[next] })}
          onClick={switchLang}
          className="flex items-center gap-1 rounded-full border border-ptGreen-600/20 bg-ptGreen-50 px-2.5 py-1.5 text-xs font-bold text-ptGreen-700 transition hover:bg-ptGreen-100 active:scale-95"
        >
          <Fa name="language" className="text-sm" />
          <span aria-hidden="true">{LANG_NAMES[next]}</span>
        </button>

        <BellMenu />

        <Link to={paths.chats} aria-label={chats > 0 ? t('shell.header.messagesNew', { count: chats }) : t('shell.header.messages')} className={ROUND}>
          <Fa name="comment-dots" className="text-sm text-ptGreen-600" />
          <Count value={chats} className="bg-ptGreen-600" />
        </Link>
      </div>
    </header>
  );
}

/** The bell. It opens a short list of the newest news; the full list is one tap away. */
function BellMenu() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { pathname } = useLocation();
  const { data } = useCounters();
  const unread = data?.notifications ?? 0;
  // Nothing is fetched until the list is opened.
  const list = useNotifications(open);
  const markAll = useMarkAllRead();
  const markRead = useMarkRead();
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).slice(0, 5);

  // Close on a tap outside, on Escape, and when the screen changes.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unread > 0 ? t('shell.header.notificationsNew', { count: unread }) : t('shell.header.notifications')}
        onClick={() => setOpen((v) => !v)}
        className={ROUND}
      >
        <Fa name="bell" className="text-xs" />
        <Count value={unread} className="bg-ptRed-500" />
      </button>

      {open && (
        <div id={panelId} className="bm-fade-in absolute right-0 z-50 mt-2 w-72 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
            <span className="text-xs font-bold text-slate-900">{t('shell.header.notifications')}</span>
            <button type="button" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()} className="text-[10px] font-bold text-ptGreen-600 disabled:opacity-40">
              {t('shell.header.markAll')}
            </button>
          </div>

          <div className="space-y-2 text-xs">
            {list.isPending && <p className="p-2 text-[11px] text-slate-500">{t('common.loading')}</p>}
            {list.isError && <p className="p-2 text-[11px] text-slate-500">{t('common.errors.generic')}</p>}
            {list.isSuccess && items.length === 0 && <p className="p-2 text-[11px] text-slate-500">{t('shell.header.none')}</p>}
            {items.map((n) => {
              const look = NOTIFICATION_LOOK[n.type];
              const href = notificationHref(n);
              const body = (
                <>
                  <Fa name={look.icon} className={cn('mt-0.5', look.text)} />
                  <span className="block min-w-0">
                    <span className="block break-words font-semibold text-slate-800">
                      {notificationWho(t, n)} {notificationText(t, n)}
                    </span>
                    <span className="text-[10px] text-slate-500">{relativeTime(n.createdAt, t, i18n.language)}</span>
                  </span>
                </>
              );
              const row = cn('flex items-start gap-2 rounded-xl p-2 text-left', n.read ? 'bg-slate-50' : 'bg-emerald-50/70');
              return href ? (
                <Link key={n.id} to={href} onClick={() => !n.read && markRead.mutate(n.id)} className={row}>
                  {body}
                </Link>
              ) : (
                <button key={n.id} type="button" onClick={() => !n.read && markRead.mutate(n.id)} className={cn(row, 'w-full')}>
                  {body}
                </button>
              );
            })}
          </div>

          <Link to={paths.notifications} className="block rounded-xl bg-slate-100 py-1.5 text-center text-[11px] font-bold text-slate-700 hover:bg-slate-200">
            {t('shell.header.seeAll')}
          </Link>
        </div>
      )}
    </div>
  );
}
