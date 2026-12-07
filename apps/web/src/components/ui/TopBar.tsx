import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { BackButton } from './IconButton';

interface TopBarProps {
  title: ReactNode;
  /** A small line under the title, for example "3 friends selected". */
  subtitle?: ReactNode;
  /** Where "Back" goes when the page was opened directly (no screen to go back to). */
  fallback?: string;
  /** Use the long arrow instead of the chevron (the design does this on post pages). */
  arrow?: boolean;
  /** Replaces the back button, for example a close (X) button on a "write something" screen. */
  leading?: ReactNode;
  /** Button(s) on the right: a 44px icon, or a round action such as "Post" (Button size="pill"). */
  right?: ReactNode;
  /** Thin line and white background. Most screens have it; the big-title screens and group info do not. */
  line?: boolean;
  className?: string;
}

/**
 * The bar at the top of a sub-screen (Culture bg design): a 44px chevron, a bold title (18px, 800) with an optional small
 * grey line under it, and an optional action on the right. 68px high with a little space on top, like the design.
 * Screens that need another height pass it in className (the last class wins).
 * With a line it is a white bar with a thin line under it; without a line it is see-through, so the faint pattern shows.
 */
export function TopBar({ title, subtitle, fallback = '/', arrow = false, leading, right, line = true, className }: TopBarProps) {
  return (
    <header className={cn('flex h-[68px] flex-none items-center gap-1.5 pl-2 pr-3 pt-3', line && 'border-b border-slate-200 bg-white', className)}>
      {leading ?? <BackButton fallback={fallback} arrow={arrow} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 className="m-0 truncate text-lg font-extrabold leading-snug text-slate-900">{title}</h1>
        {subtitle && <span className="truncate text-xs font-semibold text-slate-600">{subtitle}</span>}
      </div>
      {right}
    </header>
  );
}
