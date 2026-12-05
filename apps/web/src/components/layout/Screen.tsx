import type { ComponentPropsWithoutRef } from 'react';
import { Watermark, type WatermarkTone } from '@/components/ui/Watermark';
import { cn } from '@/lib/cn';

interface ScreenProps extends ComponentPropsWithoutRef<'div'> {
  /** Which pattern strength to draw behind the screen. "none" (the default, like the design) draws nothing. */
  tone?: WatermarkTone | 'none';
}

/**
 * The outer box of a screen. It fills the space it is given.
 * The screens of the design are flat (no pattern), so nothing is drawn unless a tone is asked for
 * (the welcome and call screens do). Give the colour of the screen as className, for example <Screen className="bg-white">.
 */
export function Screen({ tone = 'none', className, children, ...rest }: ScreenProps) {
  return (
    <div {...rest} className={cn('relative isolate flex min-h-0 flex-1 flex-col', className)}>
      {tone !== 'none' && <Watermark tone={tone} />}
      {children}
    </div>
  );
}
