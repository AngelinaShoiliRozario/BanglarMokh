import { cn } from '@/lib/cn';
import { FA_REGULAR, FA_SOLID } from './fa-icons.generated';

export type SolidIcon = keyof typeof FA_SOLID;
export type RegularIcon = keyof typeof FA_REGULAR;

type FaProps = { className?: string } & ({ name: SolidIcon; regular?: false } | { name: RegularIcon; regular: true });

/**
 * A Font Awesome icon drawn as a small inline SVG (see scripts/build-icons.mjs).
 * It is 1em tall, so it grows with the text size around it, exactly like the icon font in the design.
 * It is only decoration: the button or the text next to it carries the meaning, so screen readers skip it.
 */
export function Fa({ name, regular, className }: FaProps) {
  const [width, path] = regular ? FA_REGULAR[name as RegularIcon] : FA_SOLID[name as SolidIcon];
  return (
    <svg
      viewBox={`0 0 ${width} 512`}
      width={`${(width / 512).toFixed(3)}em`}
      height="1em"
      aria-hidden="true"
      focusable="false"
      className={cn('inline-block flex-none overflow-visible fill-current align-[-0.125em]', className)}
    >
      <path d={path} />
    </svg>
  );
}
