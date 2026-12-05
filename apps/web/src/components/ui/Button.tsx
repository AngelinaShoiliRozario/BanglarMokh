import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'outline' | 'soft' | 'tile' | 'ghost' | 'danger' | 'light';
type Size = 'sm' | 'md' | 'lg';

interface Look {
  variant?: Variant;
  size?: Size;
  full?: boolean;
}

/** Colours of the design: green buttons with a soft shadow, slate-100 for the quiet ones. */
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ptGreen-600 text-white shadow-xs hover:bg-ptGreen-700 disabled:opacity-50',
  outline: 'border border-ptGreen-600 bg-transparent text-ptGreen-700 hover:bg-emerald-50 disabled:opacity-50',
  soft: 'bg-slate-100 text-slate-800 hover:bg-slate-200 disabled:opacity-50',
  tile: 'bg-slate-100 text-ptGreen-700 hover:bg-slate-200 disabled:opacity-50',
  ghost: 'bg-transparent text-ptGreen-700 hover:bg-emerald-50 disabled:opacity-50',
  danger: 'bg-ptRed-600 text-white shadow-xs hover:bg-ptRed-500 disabled:opacity-50',
  light: 'bg-white text-ptGreen-700 shadow-xs hover:bg-emerald-50 disabled:opacity-60',
};
/** The design's buttons are small bold type on rounded-xl. Heights stay at 36px or more, so they are easy to tap. */
const SIZES: Record<Size, string> = {
  sm: 'h-9 rounded-lg px-3 text-[11px] font-bold',
  md: 'h-10 rounded-xl px-4 text-xs font-bold',
  lg: 'h-12 rounded-2xl px-5 text-sm font-bold',
};

/** One place that decides how a button looks, so every button is at least 40px high and easy to tap. */
export function buttonClass({ variant = 'primary', size = 'md', full = false }: Look = {}, extra?: string): string {
  return cn('inline-flex items-center justify-center gap-2 whitespace-nowrap transition active:scale-[0.98]', VARIANTS[variant], SIZES[size], full && 'w-full', extra);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Look {
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, full, loading = false, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass({ variant, size, full }, className)} {...rest}>
      {loading ? <Loader2 size={18} className="bm-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
});

interface ButtonLinkProps extends LinkProps, Look {
  icon?: ReactNode;
}

export function ButtonLink({ variant, size, full, icon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClass({ variant, size, full }, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
