import type { Notification } from '@banglarmokh/contracts';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { BackButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useAcceptRequest, useFriendRequests } from '@/lib/api/hooks/friends';
import { useMarkAllRead, useMarkRead, useNotifications } from '@/lib/api/hooks/notifications';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { relativeTime } from '@/lib/format';
import { NOTIFICATION_LOOK, notificationHref, notificationText, notificationWho } from '@/lib/notification-info';
import { paths } from '@/lib/paths';

/** Screen 14: what happened since you last looked. */
export function Notifications() {
  const { t } = useTranslation();
  const list = useNotifications();
  const markAll = useMarkAllRead();
  const requests = useFriendRequests();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const fresh = items.filter((n) => !n.read);
  const earlier = items.filter((n) => n.read);

  return (
    <Screen className="bg-white">
      <header className="flex h-[68px] flex-none items-center gap-1.5 pl-2 pr-3 pt-3">
        <BackButton fallback="/" />
        <h1 className="m-0 min-w-0 flex-1 truncate text-[22px] font-extrabold">{t('notifications.title')}</h1>
        <Button
          variant="tile"
          disabled={fresh.length === 0 || markAll.isPending}
          className="h-10 rounded-full px-3 text-[13px] font-extrabold"
          onClick={() => markAll.mutate(undefined, { onSuccess: () => toast.show(t('notifications.markAllDone')), onError: (e) => toast.error(errorText(e)) })}
        >
          {t('notifications.markAll')}
        </Button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-1">
        {list.isPending && <Loading />}
        {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.isSuccess && items.length === 0 && <EmptyState icon={<Fa name="bell" className="text-2xl" />} body={t('notifications.empty')} />}

        {fresh.length > 0 && <Group title={t('notifications.new')} items={fresh} requests={requests.data?.items ?? []} />}
        {earlier.length > 0 && <Group title={t('notifications.earlier')} items={earlier} requests={requests.data?.items ?? []} />}

        {list.hasNextPage && (
          <div className="px-3.5 pt-3">
            <Button variant="soft" size="lg" full loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {t('notifications.more')}
            </Button>
          </div>
        )}
      </main>
    </Screen>
  );
}

function Group({ title, items, requests }: { title: string; items: Notification[]; requests: ReadonlyArray<{ id: string; user: { id: string } }> }) {
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const accept = useAcceptRequest();

  return (
    <section aria-label={title}>
      <h2 className="m-0 px-2 pb-1.5 pt-3 text-[13px] font-extrabold text-muted">{title}</h2>
      <ul className="m-0 list-none p-0">
        {items.map((n) => {
          const actorId = n.actor?.id;
          const requestId = actorId ? requests.find((r) => r.user.id === actorId)?.id : undefined;
          const isConfirmed = !!actorId && confirmed.has(actorId);
          return (
            <Row
              key={n.id}
              n={n}
              action={
                n.type === 'friend_request' && actorId ? (
                  isConfirmed ? (
                    <FriendsPill />
                  ) : requestId ? (
                    <ConfirmButton
                      name={n.actor?.name ?? ''}
                      busy={accept.isPending}
                      onClick={() =>
                        accept.mutate(requestId, {
                          onSuccess: () => setConfirmed((set) => new Set(set).add(actorId)),
                          onError: (e) => toast.error(errorText(e)),
                        })
                      }
                    />
                  ) : null
                ) : n.type === 'call' && actorId ? (
                  <AnswerLink actorId={actorId} name={n.actor?.name ?? ''} />
                ) : null
              }
            />
          );
        })}
      </ul>
    </section>
  );
}

function ConfirmButton({ name, busy, onClick }: { name: string; busy: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button size="sm" className="h-[34px] px-3 text-[12px] font-extrabold" disabled={busy} aria-label={t('notifications.confirmLabel', { name })} onClick={onClick}>
      {t('notifications.confirm')}
    </Button>
  );
}

function FriendsPill() {
  const { t } = useTranslation();
  return <span className="flex h-[34px] items-center rounded-xl bg-brand-tint px-3 text-[12px] font-extrabold text-brand">{t('notifications.friends')}</span>;
}

function AnswerLink({ actorId, name }: { actorId: string; name: string }) {
  const { t } = useTranslation();
  return (
    <Link to={paths.call.incoming(actorId)} aria-label={t('notifications.answerLabel', { name })} className="flex h-9 items-center rounded-full bg-online px-3.5 text-[13px] font-extrabold text-white">
      {t('notifications.answer')}
    </Link>
  );
}

function Row({ n, action }: { n: Notification; action: ReactNode }) {
  const { t, i18n } = useTranslation();
  const markRead = useMarkRead();
  const href = notificationHref(n);
  const unread = !n.read;
  const look = NOTIFICATION_LOOK[n.type];
  const who = notificationWho(t, n);

  const picture = (
    <span className="relative flex-none">
      {n.actor ? (
        <Avatar user={n.actor} size={52} />
      ) : (
        <span aria-hidden="true" className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-brand text-[19px] font-extrabold text-white">
          {brand.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span aria-hidden="true" className={cn('absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-[2.5px] border-white text-white', look.bg)}>
        <Fa name={look.icon} className="text-[10px]" />
      </span>
    </span>
  );

  const body = (
    <>
      <span className="block text-[14px] leading-5">
        <strong className="font-extrabold">{who}</strong> <span className="break-words">{notificationText(t, n)}</span>
      </span>
      <span className={cn('mt-1 block text-[12px] font-bold', unread ? 'text-brand' : 'text-muted-2')}>{relativeTime(n.createdAt, t, i18n.language)}</span>
    </>
  );

  return (
    <li className={cn('flex gap-3 rounded-2xl px-2 py-2.5', unread ? 'bg-brand-tint-2' : 'bg-white')}>
      {picture}
      {href ? (
        <Link to={href} onClick={() => unread && markRead.mutate(n.id)} className="min-w-0 flex-1">
          {body}
        </Link>
      ) : unread ? (
        // Nothing to open, but a tap still marks the news as read.
        <button type="button" onClick={() => markRead.mutate(n.id)} className="min-w-0 flex-1 text-left">
          {body}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{body}</div>
      )}
      {action && <span className="flex flex-none items-center self-center">{action}</span>}
      {unread && (
        <span className="flex-none self-center">
          <span aria-hidden="true" className="block h-2.5 w-2.5 rounded-full bg-brand" />
          <span className="sr-only-label">{t('notifications.unread')}</span>
        </span>
      )}
    </li>
  );
}
