import { useTranslation } from 'react-i18next';
import { Fa } from '@/components/ui/Fa';
import { cn } from '@/lib/cn';

/** Five stars, filled up to the rating. Only decoration: the number next to it says the same thing. */
export function Stars({ value, className }: { value: number; className?: string }) {
  const filled = Math.round(value);
  return (
    <span aria-hidden="true" className={cn('inline-flex gap-0.5 text-[11px]', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Fa key={n} name="star" className={n <= filled ? 'text-amber-500' : 'text-slate-300'} />
      ))}
    </span>
  );
}

interface StarPickerProps {
  /** Called with 1 to 5. */
  onPick: (rating: number) => void;
  busy?: boolean;
}

/** Five buttons. Each one says "Rate 3 of 5" to a screen reader. */
export function StarPicker({ onPick, busy = false }: StarPickerProps) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('bookings.rate.title')} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={busy}
          aria-label={t('bookings.rate.star', { count: n })}
          onClick={() => onPick(n)}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-lg text-amber-500 transition active:scale-90 disabled:opacity-50"
        >
          <Fa name="star" />
        </button>
      ))}
    </div>
  );
}
