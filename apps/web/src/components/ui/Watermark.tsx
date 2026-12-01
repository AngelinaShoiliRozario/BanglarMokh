import { memo, useId } from 'react';
import { cn } from '@/lib/cn';

/**
 * The "Culture bg" pattern from the design: very faint folk motifs (elephant, horse, bird and hand fan)
 * repeated behind a screen. It is only decoration, so screen readers skip it, it never catches a tap,
 * and it is hidden when the person asks for more contrast or uses a forced-colours theme.
 *
 *  light = green motifs on a light screen   (5% strong)
 *  dark  = white motifs on a dark screen    (7% strong)
 *  hero  = white motifs on the green Welcome screen (10% strong)
 *
 * The shapes are drawn once with "currentColor", so the colour comes from the tone and nothing is duplicated.
 */
export type WatermarkTone = 'light' | 'dark' | 'hero';

const TONES: Record<WatermarkTone, { color: string; opacity: number }> = {
  light: { color: 'text-brand', opacity: 0.05 },
  dark: { color: 'text-white', opacity: 0.07 },
  hero: { color: 'text-white', opacity: 0.1 },
};

export const Watermark = memo(function Watermark({ tone = 'light' }: { tone?: WatermarkTone }) {
  // Every copy needs its own ids, because the pattern is found by id.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { color, opacity } = TONES[tone];

  return (
    <svg aria-hidden="true" className={cn('pointer-events-none absolute inset-0 -z-10 h-full w-full contrast-more:hidden forced-colors:hidden', color)}>
      <defs>
        <symbol id={`${uid}-hati`} viewBox="0 0 120 100">
          <path d="M18 46Q6 52 10 74" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <rect x="26" y="66" width="13" height="27" rx="6" fill="currentColor" />
          <rect x="46" y="68" width="13" height="25" rx="6" fill="currentColor" />
          <rect x="66" y="68" width="13" height="25" rx="6" fill="currentColor" />
          <rect x="84" y="66" width="13" height="27" rx="6" fill="currentColor" />
          <rect x="18" y="26" width="84" height="50" rx="24" fill="currentColor" />
          <path d="M98 50Q116 54 112 82" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
          <circle cx="96" cy="42" r="21" fill="currentColor" />
          <path d="M32 30H82L78 58H36Z" fill="none" stroke="currentColor" strokeWidth="3" />
          <path d="M44 44L52 36L60 44L52 52Z" fill="currentColor" />
          <path d="M60 44L68 36L76 44L68 52Z" fill="currentColor" />
          <path d="M42 28Q57 2 72 28Z" fill="currentColor" />
        </symbol>
        <symbol id={`${uid}-ghora`} viewBox="0 0 120 100">
          <path d="M18 48Q2 52 6 80" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
          <rect x="26" y="66" width="9" height="28" rx="4" fill="currentColor" />
          <rect x="40" y="68" width="9" height="26" rx="4" fill="currentColor" />
          <rect x="72" y="68" width="9" height="26" rx="4" fill="currentColor" />
          <rect x="87" y="66" width="9" height="28" rx="4" fill="currentColor" />
          <ellipse cx="55" cy="56" rx="38" ry="19" fill="currentColor" />
          <path d="M78 50L88 18L106 14Q114 16 112 26L108 36L98 36L96 60Z" fill="currentColor" />
          <path d="M91 18L93 5L99 16Z" fill="currentColor" />
          <path d="M86 20Q80 34 86 54" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
          <path d="M40 38Q56 34 72 40L70 60H42Z" fill="currentColor" />
        </symbol>
        <symbol id={`${uid}-pakhi`} viewBox="0 0 100 90">
          <path d="M44 66V82M56 66V82M38 84H50M52 84H64" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M24 44L4 28L8 44L2 52L10 58L26 54Z" fill="currentColor" />
          <path d="M68 18L70 6L75 16L80 8L80 18Z" fill="currentColor" />
          <path d="M32 44Q50 30 66 46Q52 64 32 44Z" fill="currentColor" />
          <circle cx="68" cy="54" r="2" fill="currentColor" />
          <circle cx="62" cy="58" r="2" fill="currentColor" />
        </symbol>
        <symbol id={`${uid}-pakha`} viewBox="0 0 80 110">
          <rect x="35" y="66" width="10" height="42" rx="5" fill="currentColor" />
          <circle cx="40" cy="38" r="34" fill="none" stroke="currentColor" strokeWidth="4" />
          <circle cx="40" cy="38" r="26" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="5 4" />
          <path d="M40 38V8M40 38L61 17M40 38H70M40 38L61 59M40 38V68M40 38L19 59M40 38H10M40 38L19 17" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="40" cy="38" r="9" fill="currentColor" />
          <rect x="31" y="70" width="18" height="6" rx="2" fill="currentColor" />
        </symbol>
        <pattern id={`${uid}-wm`} width="200" height="190" patternUnits="userSpaceOnUse">
          <use href={`#${uid}-hati`} x="10" y="14" width="60" height="50" />
          <use href={`#${uid}-pakhi`} x="122" y="30" width="46" height="41" />
          <use href={`#${uid}-pakha`} x="34" y="108" width="28" height="39" />
          <use href={`#${uid}-ghora`} x="104" y="112" width="62" height="52" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${uid}-wm)`} opacity={opacity} />
    </svg>
  );
});
