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

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand text-white disabled:bg-brand-disabled',
  outline: 'border-[1.5px] border-brand bg-transparent text-brand disabled:opacity-50',
  soft: 'bg-page text-ink disabled:opacity-50',
  tile: 'bg-page text-brand disabled:opacity-50',
  ghost: 'bg-transparent text-brand disabled:opacity-50',
  danger: 'bg-danger text-white disabled:opacity-50',
  light: 'bg-white text-brand disabled:opacity-60',
};
const SIZES: Record<Size, string> = {
  sm: 'h-10 rounded-xl px-3.5 text-[13px] font-bold',
  md: 'h-11 rounded-xl px-4 text-[14px] font-bold',
  lg: 'h-14 rounded-2xl px-5 text-[16px] font-bold',
};

/** One place that decides how a button looks, so every button is at least 40px high and easy to tap. */
export function buttonClass({ variant = 'primary', size = 'md', full = false }: Look = {}, extra?: string): string {
  return cn('inline-flex items-center justify-center gap-2 whitespace-nowrap transition-opacity active:opacity-80', VARIANTS[variant], SIZES[size], full && 'w-full', extra);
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
