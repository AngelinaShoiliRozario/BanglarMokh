import type { Service } from '@banglarmokh/contracts';
import { bookingSlots } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FIELD, Field } from '@/components/market/Field';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useBookService } from '@/lib/api/hooks/services';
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
    <div className="flex flex-col gap-4">
      <div className="pr-12">
        <span className="text-[11px] font-extrabold uppercase tracking-wide text-ptGreen-600">{t('services.book.tag')}</span>
        <h2 className="m-0 text-[21px] font-extrabold leading-snug text-ink">{service.owner.name}</h2>
        <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-muted">
          {service.title} • {service.rate}
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t('services.book.day')}>
            {(p) => <input {...p} type="date" required value={day} min={bookableDay(0)} max={bookableDay(MAX_BOOKING_DAYS_AHEAD)} onChange={(e) => setDay(e.target.value)} className={FIELD} />}
          </Field>
          <Field label={t('services.book.slot')}>
            {(p) => (
              <select {...p} value={slot} onChange={(e) => setSlot(e.target.value as Slot)} className={FIELD}>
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
          {(p) => <input {...p} value={address} maxLength={120} required autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} placeholder={t('services.book.addressPlaceholder')} className={FIELD} />}
        </Field>
        <Note icon="triangle-exclamation">{t('services.book.safe')}</Note>
        <Button type="submit" size="lg" full disabled={!ready} loading={book.isPending}>
          {t('services.book.submit')}
        </Button>
      </form>
    </div>
  );
}
