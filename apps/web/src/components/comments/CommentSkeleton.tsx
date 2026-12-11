import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';

/**
 * A grey outline of six comments while they load. Each row is as tall as a real one (a 32px picture, a 52px bubble for one line or
 * 72px for two, and the thin line of "Helpful · Reply" under it), so nothing jumps when the real comments arrive.
 * The grey blocks pulse softly; a phone that asks for less movement shows them still.
 */
const ROWS = [
  { bubble: 'w-44', tall: false, line: 'w-24' },
  { bubble: 'w-56', tall: true, line: 'w-28' },
  { bubble: 'w-36', tall: false, line: 'w-24' },
  { bubble: 'w-52', tall: true, line: 'w-20' },
  { bubble: 'w-40', tall: false, line: 'w-28' },
  { bubble: 'w-48', tall: false, line: 'w-24' },
] as const;

const BLOCK = 'bg-slate-200 animate-pulse motion-reduce:animate-none';

export function CommentSkeleton({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-busy="true" className={cn('flex flex-col gap-1', className)}>
      <span className="sr-only-label">{t('common.loading')}</span>
      {ROWS.map((row, i) => (
        <div key={i} aria-hidden="true" className="flex items-start gap-2">
          <div className={cn('h-8 w-8 flex-none rounded-full', BLOCK)} />
          <div className="min-w-0 flex-1">
            <div className={cn('max-w-full rounded-[18px]', row.bubble, row.tall ? 'h-[72px]' : 'h-[52px]', BLOCK)} />
            <div className={cn('mt-0.5 h-3 max-w-full rounded-full', row.line, BLOCK)} />
          </div>
        </div>
      ))}
    </div>
  );
}
