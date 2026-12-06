import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { Button } from './Button';

export function Spinner({ size = 24, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn('bm-spin text-brand', className)} aria-hidden="true" />;
}

/** Centered spinner for a whole screen or a section. */
export function Loading({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" className={cn('flex flex-1 items-center justify-center py-12', className)}>
      <Spinner size={28} />
      <span className="sr-only-label">{t('common.loading')}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-xl bg-slate-200', className)} />;
}

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({ error, onRetry, className }: ErrorStateProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      <p className="m-0 text-sm leading-relaxed text-slate-600">{errorText(error)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title?: string;
  body: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, body, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-8 py-12 text-center', className)}>
      {icon && <div className="mb-1 flex h-[72px] w-[72px] items-center justify-center rounded-full bg-ptGreen-100 text-2xl text-ptGreen-600">{icon}</div>}
      {title && <h2 className="m-0 text-lg font-extrabold text-slate-900">{title}</h2>}
      <p className="m-0 text-sm leading-relaxed text-slate-600">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Small red message under a form field or button. */
export function InlineError({ children, id }: { children: ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="m-0 text-[13px] font-semibold leading-snug text-ptRed-600">
      {children}
    </p>
  );
}
