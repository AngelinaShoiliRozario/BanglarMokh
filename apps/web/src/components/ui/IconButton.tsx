import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Fa } from '@/components/ui/Fa';
import { cn } from '@/lib/cn';
import { useGoBack } from '@/lib/navigation';

/** Round buttons are 36px (the design uses 32px). */
const BASE = 'relative inline-flex h-9 w-9 flex-none items-center justify-center rounded-full transition active:opacity-70';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: a round icon has no text, so screen readers need this. */
  label: string;
  children: ReactNode;
  tone?: 'plain' | 'tile' | 'brand' | 'glass';
}

const TONES = {
  plain: 'text-slate-700 hover:bg-slate-100',
  tile: 'bg-slate-100 text-slate-800 hover:bg-slate-200',
  brand: 'bg-ptGreen-600 text-white hover:bg-ptGreen-700',
  glass: 'bg-slate-900/55 text-white',
} as const;

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ label, children, tone = 'plain', className, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} aria-label={label} className={cn(BASE, TONES[tone], className)} {...rest}>
      {children}
    </button>
  );
});

interface IconLinkProps extends LinkProps {
  label: string;
  tone?: 'plain' | 'tile' | 'brand' | 'glass';
}

export function IconLink({ label, tone = 'plain', className, children, ...rest }: IconLinkProps) {
  return (
    <Link aria-label={label} className={cn(BASE, TONES[tone], className)} {...rest}>
      {children}
    </Link>
  );
}

interface BackButtonProps {
  fallback?: string;
  tone?: 'plain' | 'tile' | 'glass';
  /** Kept for old callers. The design uses the same long arrow everywhere. */
  arrow?: boolean;
  className?: string;
}

export function BackButton({ fallback = '/', tone = 'plain', className }: BackButtonProps) {
  const { t } = useTranslation();
  const back = useGoBack(fallback);
  return (
    <IconButton label={t('common.back')} tone={tone} onClick={back} className={className}>
      <Fa name="arrow-left" className="text-sm" />
    </IconButton>
  );
}
