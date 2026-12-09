import type { TrustTick } from '@banglarmokh/contracts';
import { BadgeCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/cn';
import { fullDate } from '@/lib/work';

interface TrustStripProps {
  ticks: TrustTick[];
  className?: string;
}

/**
 * The trust strip: one small green pill for each check the person really passed, each with the day it was made.
 * Only checked things get a pill. A tap on "What do the ticks mean?" says in plain words what each check is and, as important,
 * what it is not (a tick is not a work permit and not a promise of a job).
 */
export function TrustStrip({ ticks, className }: TrustStripProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  if (ticks.length === 0) return null;

  return (
    <div className={cn('flex flex-col items-start gap-1', className)}>
      <ul aria-label={t('work.trust.label')} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {ticks.map((tick) => (
          <li key={tick.level} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-tint px-3 text-xs font-extrabold text-ptGreen-700">
            <BadgeCheck size={16} strokeWidth={2.4} aria-hidden="true" />
            <span>{t(`work.trust.levels.${tick.level}`)}</span>
            <span className="font-semibold text-ptGreen-600">· {fullDate(tick.at, i18n.language)}</span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setOpen(true)} className="-ml-1 flex min-h-11 items-center rounded-lg px-1 text-[13px] font-bold text-ptGreen-600 underline underline-offset-2">
        {t('work.trust.open')}
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={t('work.trust.explainTitle')}>
        <h2 className="m-0 pb-3 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
          {t('work.trust.explainTitle')}
        </h2>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {ticks.map((tick) => (
            <li key={tick.level} className="flex gap-3 rounded-2xl bg-field p-3.5">
              <BadgeCheck size={22} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-ptGreen-600" />
              <div className="min-w-0">
                <p className="m-0 text-[15px] font-extrabold text-ink">
                  {t(`work.trust.levels.${tick.level}`)} <span className="font-semibold text-muted">· {fullDate(tick.at, i18n.language)}</span>
                </p>
                <p className="m-0 mt-1 text-sm leading-[21px] text-muted">{t(`work.trust.meaning.${tick.level}`)}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-3 rounded-2xl bg-amber-50 p-3.5 text-[13px] font-semibold leading-[19px] text-amber-900">{t('work.trust.note')}</p>
      </Sheet>
    </div>
  );
}
