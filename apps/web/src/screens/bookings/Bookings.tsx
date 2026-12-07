import type { Booking, BookingStatus } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { StarPicker, Stars } from '@/components/market/Stars';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { Note } from '@/components/ui/Note';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useBookings, useContactBooking, useRateBooking, useSetBookingStatus } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { dayText } from '@/lib/marketplace';
import { paths } from '@/lib/paths';

type Role = 'customer' | 'provider';

/** The little status tag, in the same soft colours as the other tags of the design. */
const STATUS_LOOK: Record<BookingStatus, string> = {
  requested: 'bg-tone-0-bg text-tone-0-fg',
  accepted: 'bg-tone-4-bg text-tone-4-fg',
  completed: 'bg-brand-tint text-ptGreen-600',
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
    <Screen className="bg-page">
      <TopBar title={t('bookings.title')} fallback={paths.services} />
      <div className="flex-none border-b border-line bg-white px-4 pb-3 pt-1">
        <Segmented
          label={t('bookings.tabs.label')}
          value={role}
          onChange={setRole}
          options={[
            { id: 'customer', label: t('bookings.tabs.customer') },
            { id: 'provider', label: t('bookings.tabs.provider') },
          ]}
        />
      </div>

      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-6 pt-3 [&>*]:flex-none">
        <Note icon="triangle-exclamation">{t('bookings.safe')}</Note>

        {list.isPending && (
          <div className="flex flex-col gap-3" role="status" aria-busy="true">
            {[0, 1].map((n) => (
              <Skeleton key={n} className="h-36 rounded-[20px]" />
            ))}
          </div>
        )}
        {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.data && items.length === 0 && <EmptyState icon={<Fa name="calendar-check" className="text-2xl" />} body={t(`bookings.empty.${role}`)} />}
        {items.map((b) => (
          <BookingCard key={b.id} booking={b} role={role} />
        ))}
        {list.hasNextPage && (
          <Button variant="soft" size="lg" full loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {t('bookings.showMore')}
          </Button>
        )}
      </main>
    </Screen>
  );
}

/** The action buttons of a booking share the row: each is at least 110px wide, so on a small phone they wrap onto two lines. */
const BTN = 'min-w-[110px] flex-1';
const RED = 'bg-ptRed-50 text-ptRed-600 hover:bg-red-100';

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
    <article className="flex flex-col gap-3 rounded-[20px] bg-white p-4">
      <div className="flex items-start gap-3">
        <Avatar user={other} size={48} shape="square" className="rounded-2xl" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="m-0 truncate text-[17px] font-extrabold leading-snug text-ink">{b.service.title}</h2>
            <span className={cn('flex h-5 flex-none items-center rounded-md px-1.5 text-[11px] font-extrabold', STATUS_LOOK[b.status])}>{t(`bookings.status.${b.status}`)}</span>
          </div>
          <p className="m-0 text-[13px] font-bold text-slate-700">{t(`bookings.with.${role}`, { name: other.name })}</p>
          <p className="m-0 mt-1 text-[13px] leading-[18px] text-muted">
            <Fa name="calendar-days" strokeWidth={2.2} className="mr-1" />
            {t('bookings.when', { day: dayText(b.day, i18n.language), slot: t(`services.slots.${b.slot}`) })}
          </p>
          {b.address ? (
            <p className="m-0 text-[13px] leading-[18px] text-muted">
              <Fa name="location-dot" strokeWidth={2.2} className="mr-1 text-ptRed-600" />
              {t('bookings.address', { address: b.address })}
            </p>
          ) : (
            role === 'provider' && b.status === 'requested' && <p className="m-0 text-[13px] leading-[18px] text-muted">{t('bookings.addressLater')}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {role === 'provider' && b.status === 'requested' && (
          <>
            <Button className={BTN} disabled={setStatus.isPending} onClick={() => change('accepted')}>
              {t('bookings.accept')}
            </Button>
            <Button variant="soft" className={cn(BTN, RED)} disabled={setStatus.isPending} onClick={() => setConfirm('declined')}>
              {t('bookings.decline')}
            </Button>
          </>
        )}
        {role === 'provider' && b.status === 'accepted' && (
          <Button className={BTN} disabled={setStatus.isPending} onClick={() => change('completed')}>
            {t('bookings.complete')}
          </Button>
        )}
        {(b.status === 'accepted' || (role === 'customer' && b.status === 'requested')) && (
          <Button variant="soft" className={cn(BTN, RED)} disabled={setStatus.isPending} onClick={() => setConfirm('cancelled')}>
            {t('bookings.cancel')}
          </Button>
        )}
        {alive && (
          <Button
            variant="soft"
            className={BTN}
            icon={<Fa name="comment-dots" strokeWidth={2.2} className="text-base text-ptGreen-600" />}
            disabled={contact.isPending}
            aria-label={t('bookings.messageLabel', { name: other.name, title: b.service.title })}
            onClick={message}
          >
            {t('bookings.message')}
          </Button>
        )}
      </div>

      {b.status === 'completed' && (
        <div className="flex flex-col gap-2 rounded-2xl bg-field p-3">
          {b.rating !== null ? (
            <p className="m-0 flex items-center gap-2 text-[13px] font-bold text-slate-700">
              <Stars value={b.rating} />
              {t(role === 'customer' ? 'bookings.rate.yours' : 'bookings.rate.theirs', { count: b.rating })}
            </p>
          ) : role === 'customer' ? (
            <>
              <p className="m-0 text-[13px] font-bold text-slate-700">{t('bookings.rate.title')}</p>
              <StarPicker
                busy={rate.isPending}
                onPick={(rating) => rate.mutate({ id: b.id, rating }, { onSuccess: () => toast.show(t('bookings.rate.thanks')), onError: (e) => toast.error(errorText(e)) })}
              />
            </>
          ) : (
            <p className="m-0 text-[13px] text-muted-2">{t('bookings.rate.none')}</p>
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
