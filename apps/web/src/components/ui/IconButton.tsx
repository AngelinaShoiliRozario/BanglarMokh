import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Fa } from '@/components/ui/Fa';
import { cn } from '@/lib/cn';
import { useGoBack } from '@/lib/navigation';

/** Round buttons are 44px, like the design. */
const BASE = 'relative inline-flex h-11 w-11 flex-none items-center justify-center rounded-full transition active:opacity-70';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: a round icon has no text, so screen readers need this. */
  label: string;
  children: ReactNode;
  tone?: 'plain' | 'tile' | 'brand' | 'glass';
}

const TONES = {
  plain: 'text-slate-900 hover:bg-slate-100',
  tile: 'bg-slate-100 text-slate-900 hover:bg-slate-200',
  brand: 'bg-ptGreen-600 text-white hover:bg-ptGreen-700',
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
  /** plain = chevron without a background (most screens), tile = arrow on a grey rounded square (sign-up steps), glass = on a photo or video. */
  tone?: 'plain' | 'tile' | 'glass';
  /** Draw the long arrow instead of the chevron (the design does this on post pages and sign-up steps). */
  arrow?: boolean;
  className?: string;
}

export function BackButton({ fallback = '/', tone = 'plain', arrow = false, className }: BackButtonProps) {
  const { t } = useTranslation();
  const back = useGoBack(fallback);
  const long = arrow || tone === 'tile';
  return (
    <IconButton label={t('common.back')} tone={tone} onClick={back} className={cn(tone === 'tile' && 'rounded-[14px]', className)}>
      {long ? <Fa name="arrow-left" className="text-[22px]" /> : <Fa name="chevron-left" strokeWidth={2.2} className="text-[22px]" />}
    </IconButton>
  );
}
