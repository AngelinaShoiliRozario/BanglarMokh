import type { Service } from '@banglarmokh/contracts';
import { bookingSlots } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FIELD_WHITE, Field } from '@/components/market/Field';
import { Fa } from '@/components/ui/Fa';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useBookService } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { bookableDay, MAX_BOOKING_DAYS_AHEAD } from '@/lib/marketplace';

type Slot = (typeof bookingSlots)[number];

interface BookSheetProps {
  /** The service to book. Null keeps the sheet closed. */
  service: Service | null;
  onClose: () => void;
}

/** "Book Service": a day, a time of day and an address. It is a request: the provider accepts or declines. */
export function BookSheet({ service, onClose }: BookSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={service !== null} onClose={onClose} title={service ? t('services.book.srTitle', { title: service.title }) : ''}>
      {service && <BookBody key={service.id} service={service} onClose={onClose} />}
    </Sheet>
  );
}

function BookBody({ service, onClose }: { service: Service; onClose: () => void }) {
  const { t } = useTranslation();
  const book = useBookService();
  const [day, setDay] = useState(() => bookableDay(1));
  const [slot, setSlot] = useState<Slot>('morning');
  const [address, setAddress] = useState('');
  const ready = day >= bookableDay(0) && day <= bookableDay(MAX_BOOKING_DAYS_AHEAD) && address.trim().length >= 2;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || book.isPending) return;
    book.mutate(
      { id: service.id, body: { day, slot, address: address.trim() } },
      {
        onSuccess: () => {
          toast.show(t('services.book.done', { name: service.owner.name }));
          onClose();
        },
        onError: (err) => toast.error(errorText(err)),
      },
    );
  };

  return (
    <div className="space-y-3">
      <div className="pr-10">
        <span className="text-[10px] font-bold uppercase text-ptGreen-700">{t('services.book.tag')}</span>
        <h2 className="m-0 text-base font-extrabold text-slate-900">{service.owner.name}</h2>
        <p className="m-0 text-xs text-slate-500">
          {service.title} • {service.rate}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('services.book.day')}>
            {(p) => <input {...p} type="date" required value={day} min={bookableDay(0)} max={bookableDay(MAX_BOOKING_DAYS_AHEAD)} onChange={(e) => setDay(e.target.value)} className={cn(FIELD_WHITE, 'bg-white')} />}
          </Field>
          <Field label={t('services.book.slot')}>
            {(p) => (
              <select {...p} value={slot} onChange={(e) => setSlot(e.target.value as Slot)} className={FIELD_WHITE}>
                {bookingSlots.map((s) => (
                  <option key={s} value={s}>
                    {t(`services.slots.${s}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label={t('services.book.address')} hint={t('services.book.addressHint')} hideLabel>
          {(p) => <input {...p} value={address} maxLength={120} required autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} placeholder={t('services.book.addressPlaceholder')} className={cn(FIELD_WHITE, 'py-2.5')} />}
        </Field>
        <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold leading-snug text-amber-900">
          <Fa name="triangle-exclamation" className="mt-0.5 flex-none text-amber-600" />
          <span>{t('services.book.safe')}</span>
        </p>
        <button
          type="submit"
          disabled={!ready || book.isPending}
          aria-busy={book.isPending || undefined}
          className="w-full rounded-2xl bg-ptGreen-600 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-ptGreen-700 disabled:opacity-50"
        >
          {t('services.book.submit')}
        </button>
      </form>
    </div>
  );
}
