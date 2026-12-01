import type { ComponentPropsWithoutRef } from 'react';
import { Watermark, type WatermarkTone } from '@/components/ui/Watermark';
import { cn } from '@/lib/cn';

interface ScreenProps extends ComponentPropsWithoutRef<'div'> {
  /** Which pattern strength to draw behind the screen. "none" draws nothing (full-screen photos and video). */
  tone?: WatermarkTone | 'none';
}

/**
 * The outer box of a screen. It fills the space it is given, and draws the "Culture bg" pattern behind everything.
 * Parts of the screen with their own background (white header, cards) cover the pattern; transparent parts show it.
 * Give the colour of the screen as className, for example <Screen className="bg-white">.
 */
export function Screen({ tone = 'light', className, children, ...rest }: ScreenProps) {
  return (
    <div {...rest} className={cn('relative isolate flex min-h-0 flex-1 flex-col', className)}>
      {tone !== 'none' && <Watermark tone={tone} />}
      {children}
    </div>
  );
}
