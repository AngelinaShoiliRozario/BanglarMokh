import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { BackButton } from './IconButton';

interface TopBarProps {
  title: ReactNode;
  /** A small grey line under the title, for example "3 friends selected". */
  subtitle?: ReactNode;
  /** Where "Back" goes when the page was opened directly (no screen to go back to). */
  fallback?: string;
  /** Use the long arrow instead of the small chevron (the design does this on post pages). */
  arrow?: boolean;
  /** Replaces the back button, for example a close (X) button on a "write something" screen. */
  leading?: ReactNode;
  /** Button(s) on the right: a 44px icon, or a small pill such as "Post". */
  right?: ReactNode;
  /** Thin line under the bar. Most screens have it; group info does not. */
  line?: boolean;
  className?: string;
}

/**
 * The white bar at the top of a normal screen (design): back button, title on the left, optional action on the right.
 * Screens that need another height or top padding pass it in className (the last class wins).
 */
export function TopBar({ title, subtitle, fallback = '/', arrow = false, leading, right, line = true, className }: TopBarProps) {
  return (
    <header className={cn('flex h-16 flex-none items-center gap-1.5 bg-white px-2 pt-2.5', line && 'border-b border-line', className)}>
      {leading ?? <BackButton fallback={fallback} arrow={arrow} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 className="m-0 truncate text-[18px] font-extrabold leading-6">{title}</h1>
        {subtitle && <span className="truncate text-[12px] font-semibold leading-4 text-muted">{subtitle}</span>}
      </div>
      {right}
    </header>
  );
}
