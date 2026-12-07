import type { ComponentPropsWithoutRef } from 'react';
import { Watermark, type WatermarkTone } from '@/components/ui/Watermark';
import { cn } from '@/lib/cn';

interface ScreenProps extends ComponentPropsWithoutRef<'div'> {
  /** Which pattern to draw behind the screen: light (the default, faint green on a light screen), dark, hero, or "none" for photos and video. */
  tone?: WatermarkTone | 'none';
}

/**
 * The outer box of a screen. It fills the space it is given.
 * Like the Culture bg design, every screen has the faint Bangla pattern behind it, except full-screen photos and video
 * (they pass tone="none"). Give the colour of the screen as className, for example <Screen className="bg-white">.
 */
export function Screen({ tone = 'light', className, children, ...rest }: ScreenProps) {
  return (
    <div {...rest} className={cn('relative isolate flex min-h-0 flex-1 flex-col', className)}>
      {tone !== 'none' && <Watermark tone={tone} />}
      {children}
    </div>
  );
}
