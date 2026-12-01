import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/cn';

interface StepHeaderProps {
  /** 1, 2 or 3 */
  step: 1 | 2 | 3;
  backTo: string;
}

/** Back button and the three little progress bars at the top of the sign-up screens. */
export function StepHeader({ step, backTo }: StepHeaderProps) {
  const { t } = useTranslation();
  return (
    <div className="flex h-11 flex-none items-center justify-between">
      <Link to={backTo} aria-label={t('common.back')} className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-page text-ink">
        <ArrowLeft size={22} strokeWidth={2} aria-hidden="true" />
      </Link>
      <div className="flex items-center gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <div key={n} className={cn('h-1.5 w-7 rounded-[3px]', n <= step ? 'bg-brand' : 'bg-line-2')} />
        ))}
      </div>
      <div className="w-11" />
    </div>
  );
}

/** "Step 2 of 3", a big title and one line of help. The last step is a little tighter, like the design. */
export function StepIntro({ step, title, children, compact = false }: { step: 1 | 2 | 3; title: string; children?: React.ReactNode; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex flex-col', compact ? 'mt-6 gap-2' : 'mt-8 gap-2.5')}>
      <div className="text-[13px] font-bold tracking-[0.3px] text-brand">{t('auth.step', { n: step })}</div>
      <h1 className="m-0 text-[28px] font-extrabold leading-[35px] tracking-[-0.5px]">{title}</h1>
      {children && <p className="m-0 text-[15px] leading-[22px] text-muted">{children}</p>}
    </div>
  );
}
