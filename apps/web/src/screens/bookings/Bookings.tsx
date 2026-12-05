import type { Booking, BookingStatus } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { StarPicker, Stars } from '@/components/market/Stars';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useBookings, useContactBooking, useRateBooking, useSetBookingStatus } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { dayText } from '@/lib/marketplace';
import { paths } from '@/lib/paths';

type Role = 'customer' | 'provider';

const STATUS_LOOK: Record<BookingStatus, string> = {
  requested: 'bg-amber-100 text-amber-800',
  accepted: 'bg-blue-50 text-blue-700',
  completed: 'bg-emerald-100 text-ptGreen-700',
  declined: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-slate-100 text-slate-600',
};

/** My bookings: what I booked (customer) and what people booked with me (provider). */
export function Bookings() {
  const { t } = useTranslation();
  const [role, setRole] = useState<Role>('customer');
  const list = useBookings(role);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen className="bg-slate-100">
      <TopBar title={t('bookings.title')} fallback={paths.services} />
      <div className="border-b border-slate-100 bg-white px-3.5 py-2.5">
        <div role="group" aria-label={t('bookings.tabs.label')} className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-bold">
          {(['customer', 'provider'] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={role === r}
              onClick={() => setRole(r)}
              className={cn('rounded-lg py-2 transition', role === r ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
            >
              {t(`bookings.tabs.${r}`)}
            </button>
          ))}
        </div>
      </div>

      <main className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-3 pb-6">
        <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold leading-snug text-amber-900">
          <Fa name="triangle-exclamation" className="mt-0.5 flex-none text-amber-600" />
          <span>{t('bookings.safe')}</span>
        </p>

        {list.isPending && (
          <div className="space-y-3" role="status" aria-busy="true">
            {[0, 1].map((n) => (
              <Skeleton key={n} className="h-36 rounded-2xl" />
            ))}
          </div>
        )}
        {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.data && items.length === 0 && <EmptyState icon={<Fa name="calendar-check" className="text-2xl" />} body={t(`bookings.empty.${role}`)} />}
        {items.map((b) => (
          <BookingCard key={b.id} booking={b} role={role} />
        ))}
        {list.hasNextPage && (
          <button
            type="button"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {t('bookings.showMore')}
          </button>
        )}
      </main>
    </Screen>
  );
}

const BTN = 'min-w-[110px] flex-1 rounded-xl py-2 text-xs font-bold transition disabled:opacity-50';

function BookingCard({ booking: b, role }: { booking: Booking; role: Role }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const setStatus = useSetBookingStatus();
  const rate = useRateBooking();
  const contact = useContactBooking();
  const [confirm, setConfirm] = useState<'declined' | 'cancelled' | null>(null);
  const other = role === 'customer' ? b.provider : b.customer;
  const alive = b.status === 'requested' || b.status === 'accepted' || b.status === 'completed';

  const change = (status: 'accepted' | 'declined' | 'completed' | 'cancelled') =>
    setStatus.mutate(
      { id: b.id, status },
      {
        onSuccess: () => setConfirm(null),
        onError: (e) => {
          setConfirm(null);
          toast.error(errorText(e));
        },
      },
    );

  const message = () => {
    if (contact.isPending) return;
    contact.mutate(b.id, {
      onSuccess: (chat) => navigate(paths.chat(chat.id)),
      onError: (e) => toast.error(errorText(e)),
    });
  };

  return (
    <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-start gap-3">
        <Avatar user={other} size={44} shape="square" className="rounded-2xl border border-slate-200" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="m-0 truncate text-sm font-extrabold text-slate-900">{b.service.title}</h2>
            <span className={cn('shrink-0 rounded-sm px-1.5 py-0.5 text-[10px] font-bold', STATUS_LOOK[b.status])}>{t(`bookings.status.${b.status}`)}</span>
          </div>
          <p className="m-0 text-xs font-semibold text-slate-600">{t(`bookings.with.${role}`, { name: other.name })}</p>
          <p className="m-0 mt-1 text-[11px] text-slate-500">
            <Fa name="calendar-days" className="mr-1" />
            {t('bookings.when', { day: dayText(b.day, i18n.language), slot: t(`services.slots.${b.slot}`) })}
          </p>
          {b.address ? (
            <p className="m-0 text-[11px] text-slate-500">
              <Fa name="location-dot" className="mr-1 text-ptRed-500" />
              {t('bookings.address', { address: b.address })}
            </p>
          ) : (
            role === 'provider' && b.status === 'requested' && <p className="m-0 text-[11px] text-slate-500">{t('bookings.addressLater')}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {role === 'provider' && b.status === 'requested' && (
          <>
            <button type="button" disabled={setStatus.isPending} onClick={() => change('accepted')} className={cn(BTN, 'bg-ptGreen-600 text-white hover:bg-ptGreen-700')}>
              {t('bookings.accept')}
            </button>
            <button type="button" disabled={setStatus.isPending} onClick={() => setConfirm('declined')} className={cn(BTN, 'bg-red-50 text-ptRed-600 hover:bg-red-100')}>
              {t('bookings.decline')}
            </button>
          </>
        )}
        {role === 'provider' && b.status === 'accepted' && (
          <button type="button" disabled={setStatus.isPending} onClick={() => change('completed')} className={cn(BTN, 'bg-ptGreen-600 text-white hover:bg-ptGreen-700')}>
            {t('bookings.complete')}
          </button>
        )}
        {(b.status === 'accepted' || (role === 'customer' && b.status === 'requested')) && (
          <button type="button" disabled={setStatus.isPending} onClick={() => setConfirm('cancelled')} className={cn(BTN, 'bg-red-50 text-ptRed-600 hover:bg-red-100')}>
            {t('bookings.cancel')}
          </button>
        )}
        {alive && (
          <button
            type="button"
            disabled={contact.isPending}
            onClick={message}
            aria-label={t('bookings.messageLabel', { name: other.name, title: b.service.title })}
            className={cn(BTN, 'flex items-center justify-center gap-1.5 bg-slate-100 text-slate-800 hover:bg-slate-200')}
          >
            <Fa name="comment-dots" className="text-ptGreen-600" />
            {t('bookings.message')}
          </button>
        )}
      </div>

      {b.status === 'completed' && (
        <div className="space-y-1.5 rounded-2xl bg-slate-50 p-3">
          {b.rating !== null ? (
            <p className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Stars value={b.rating} />
              {t(role === 'customer' ? 'bookings.rate.yours' : 'bookings.rate.theirs', { count: b.rating })}
            </p>
          ) : role === 'customer' ? (
            <>
              <p className="text-xs font-bold text-slate-700">{t('bookings.rate.title')}</p>
              <StarPicker
                busy={rate.isPending}
                onPick={(rating) => rate.mutate({ id: b.id, rating }, { onSuccess: () => toast.show(t('bookings.rate.thanks')), onError: (e) => toast.error(errorText(e)) })}
              />
            </>
          ) : (
            <p className="text-xs text-slate-500">{t('bookings.rate.none')}</p>
          )}
        </div>
      )}

      <ConfirmSheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'declined' ? t('bookings.declineTitle') : t('bookings.cancelTitle')}
        body={confirm === 'declined' ? t('bookings.declineBody') : t('bookings.cancelBody')}
        confirm={confirm === 'declined' ? t('bookings.decline') : t('bookings.cancel')}
        danger
        busy={setStatus.isPending}
        onConfirm={() => confirm && change(confirm)}
      />
    </article>
  );
}
