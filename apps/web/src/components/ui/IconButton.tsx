import { ArrowLeft, ChevronLeft } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { useGoBack } from '@/lib/navigation';

const BASE = 'relative inline-flex h-11 w-11 flex-none items-center justify-center rounded-full transition-opacity active:opacity-70';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: a round icon has no text, so screen readers need this. */
  label: string;
  children: ReactNode;
  tone?: 'plain' | 'tile' | 'brand' | 'glass';
}

const TONES = {
  plain: 'text-muted',
  tile: 'bg-page text-ink',
  brand: 'bg-brand text-white',
  glass: 'bg-night/55 text-white',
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
  /** The design uses a long arrow on sign-in and post pages, and a small chevron everywhere else. */
  arrow?: boolean;
  className?: string;
}

export function BackButton({ fallback = '/', tone = 'plain', arrow = false, className }: BackButtonProps) {
  const { t } = useTranslation();
  const back = useGoBack(fallback);
  return (
    <IconButton label={t('common.back')} tone={tone} onClick={back} className={cn(tone === 'tile' && 'rounded-[14px]', className)}>
      {arrow ? <ArrowLeft size={22} strokeWidth={2.2} aria-hidden="true" /> : <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />}
    </IconButton>
  );
}
