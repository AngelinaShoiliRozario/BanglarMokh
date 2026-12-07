import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { PRICE } from '@/lib/marketplace';

export type PayItem = keyof typeof PRICE;

interface PaymentSheetProps {
  /** What the person tapped: the verified badge, the profile boost or the job boost. Null keeps the sheet closed. */
  item: PayItem | null;
  onClose: () => void;
}

/**
 * The pay pop-up of the design, but switched off. Payments are not built yet, so:
 *  - the Pay button cannot be pressed,
 *  - there is no card, MB WAY or Multibanco box, so nobody can type a payment detail here,
 *  - nothing here can ever give a badge, a boost or a "verified" mark (only staff can verify a company).
 * When payments are built, they must run on the payment partner's own page. This sheet must never take card numbers.
 */
export function PaymentSheet({ item, onClose }: PaymentSheetProps) {
  const { t } = useTranslation();
  const price = item ? PRICE[item] : '';
  const title = item ? t(`pay.items.${item}.title`) : '';
  return (
    <Sheet open={item !== null} onClose={onClose} title={title}>
      {item && (
        <div className="flex flex-col gap-4">
          <div className="pr-12">
            <span className="inline-flex h-5 items-center rounded-md bg-tone-0-bg px-2 text-[11px] font-extrabold uppercase tracking-wide text-tone-0-fg">{t('pay.tag')}</span>
            <h2 className="m-0 mt-1.5 text-[21px] font-extrabold leading-snug text-ink" aria-hidden="true">
              {title}
            </h2>
            <p className="m-0 text-xl font-extrabold text-ptGreen-600">{price}</p>
          </div>
          <p className="m-0 text-sm leading-[21px] text-muted">{t(`pay.items.${item}.body`)}</p>
          <Note>{t('pay.soon')}</Note>
          <Button size="lg" full disabled>
            {t('pay.button', { price })}
          </Button>
          <p className="m-0 text-xs leading-[18px] text-muted-2">{t('pay.safe')}</p>
        </div>
      )}
    </Sheet>
  );
}
