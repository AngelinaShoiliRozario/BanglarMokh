import { cn } from '@/lib/cn';

/** The picture files in /public/brand with their real shape. Fixed numbers stop the page from jumping while a picture loads. */
const FILES = {
  mark: { src: '/brand/logo-mark.png', width: 289, height: 210 },
  full: { src: '/brand/logo.png', width: 393, height: 363 },
} as const;

interface LogoProps {
  /** "mark" = the three figures under the arch (small places). "full" = with the name and the Bangla line. */
  variant?: keyof typeof FILES;
  /** Height on screen in px. The width follows the shape of the picture. */
  height?: number;
  /** Spoken name. Leave it out when the name is already written next to the logo (the picture is then only decoration). */
  label?: string;
  /** Load this picture first (use it for the big logo on the first screen). */
  priority?: boolean;
  className?: string;
}

/**
 * The banglarmokh logo, from our own domain (never from another website), so the strict image rule
 * `img-src 'self'` keeps working and nobody can swap or track the picture.
 */
export function Logo({ variant = 'mark', height = 32, label, priority = false, className }: LogoProps) {
  const file = FILES[variant];
  const width = Math.round((file.width / file.height) * height);
  return (
    <img
      src={file.src}
      width={width}
      height={height}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      draggable={false}
      className={cn('block flex-none select-none object-contain', className)}
    />
  );
}
