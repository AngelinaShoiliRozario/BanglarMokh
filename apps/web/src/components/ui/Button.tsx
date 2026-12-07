import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'outline' | 'soft' | 'tile' | 'ghost' | 'danger' | 'light' | 'tint' | 'grey';
type Size = 'sm' | 'md' | 'lg' | 'pill' | 'chip' | 'fb';

interface Look {
  variant?: Variant;
  size?: Size;
  full?: boolean;
}

/** Colours of the Culture bg design: flat green buttons, warm grey for the quiet ones, a thin green line for outlines. */
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ptGreen-600 text-white hover:bg-ptGreen-700 disabled:opacity-50',
  outline: 'border-[1.5px] border-ptGreen-600 bg-transparent text-ptGreen-600 hover:bg-ptGreen-50 disabled:opacity-50',
  soft: 'bg-slate-100 text-slate-900 hover:bg-slate-200 disabled:opacity-50',
  tile: 'bg-slate-100 text-ptGreen-600 hover:bg-slate-200 disabled:opacity-50',
  ghost: 'bg-transparent text-ptGreen-600 hover:bg-ptGreen-50 disabled:opacity-50',
  danger: 'bg-ptRed-600 text-white hover:bg-ptRed-500 disabled:opacity-50',
  light: 'bg-white text-ptGreen-600 hover:bg-ptGreen-50 disabled:opacity-60',
  /** Facebook's two quiet buttons: a light tint of the brand colour (Add friend, Join) and a plain grey (Joined, Request sent). */
  tint: 'bg-brand-tint text-ptGreen-700 hover:bg-brand-soft disabled:opacity-50',
  grey: 'bg-slate-200 text-ink hover:bg-slate-300 disabled:opacity-50',
};
/**
 * Sizes copied from the design. sm = 40px small button (r12, 13px), md = 44px (r12, 14px), lg = 56px main button (r16, 16px),
 * pill = the 40px round action in a top bar (Post, Create), chip = a small round tab-like button (Mark all read).
 */
const SIZES: Record<Size, string> = {
  sm: 'h-10 rounded-xl px-3.5 text-[13px] font-bold',
  md: 'h-11 rounded-xl px-4 text-sm font-bold',
  lg: 'h-14 rounded-2xl px-5 text-base font-bold',
  pill: 'h-10 rounded-full px-5 text-[15px] font-extrabold',
  chip: 'h-10 rounded-full px-3 text-[13px] font-extrabold',
  /** The button of a Facebook card: 36px high, 6px corners, 15px semi-bold. */
  fb: 'h-9 rounded-md px-3 text-[15px] font-semibold',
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
