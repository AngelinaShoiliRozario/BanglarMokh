import { useTranslation } from 'react-i18next';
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
        <div className="space-y-4">
          <div className="pr-10">
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">{t('pay.tag')}</span>
            <h2 className="m-0 mt-1 text-base font-extrabold text-slate-900">{title}</h2>
            <p className="m-0 text-lg font-extrabold text-ptGreen-600">{price}</p>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">{t(`pay.items.${item}.body`)}</p>
          <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold leading-snug text-amber-900">
            {t('pay.soon')}
          </p>
          <button type="button" disabled className="w-full rounded-2xl bg-slate-300 py-3 text-sm font-bold text-white">
            {t('pay.button', { price })}
          </button>
          <p className="text-[11px] leading-snug text-slate-500">{t('pay.safe')}</p>
        </div>
      )}
    </Sheet>
  );
}
