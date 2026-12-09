import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { GRID_MAX_TILES, gridLayout, ratioOf } from '@/lib/media';

/** A picture ready to draw: a safe address and the size (when known). */
export interface GridPicture {
  src: string;
  width: number | null;
  height: number | null;
}

interface MediaGridProps {
  pictures: readonly GridPicture[];
  /** Spoken name of the author, for the picture descriptions. */
  author: string;
  className?: string;
  /**
   * Only the post editor uses these three, so the picture it shows is the very same grid as the feed's: each picture becomes a button
   * (`onPick`, with its spoken name `pickLabel`), and `overlay` draws something on top of a picture (the circle that fills while it is sent).
   * The feed gives none of them, so a post in the feed is exactly as before.
   */
  onPick?: (index: number) => void;
  pickLabel?: (index: number) => string;
  overlay?: (index: number) => ReactNode;
}

/**
 * The photo grid of a post, drawn like Facebook's: pictures touch each other with a thin gap, the grid runs edge to edge,
 * and when there are more than five the fifth one says "+N". Which layout is used comes from `gridLayout` (lib/media.ts).
 * The grid itself has no link: the post card wraps it in one.
 */
export function MediaGrid({ pictures, author, className, onPick, pickLabel, overlay }: MediaGridProps) {
  const { t } = useTranslation();
  const layout = gridLayout(pictures);
  if (!layout) return null;

  /** The editor's extras for one picture: what is drawn on top, and the button that covers it. Nothing at all in the feed. */
  const extras = (index: number) => (
    <>
      {overlay?.(index)}
      {onPick && <button type="button" aria-label={pickLabel?.(index)} onClick={() => onPick(index)} className="absolute inset-0 z-10 block h-full w-full cursor-pointer bg-transparent" />}
    </>
  );

  const tile = (index: number, tileClass: string, more?: number) => {
    const p = pictures[index];
    if (!p) return null;
    return (
      <div key={index} className={cn('relative overflow-hidden bg-slate-200', tileClass)}>
        <img
          src={p.src}
          alt={t('post.photoOf', { number: index + 1, total: pictures.length, name: author })}
          loading={index === 0 ? undefined : 'lazy'}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        {more ? (
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-black/50 text-[34px] font-semibold text-white">
            +{more}
          </span>
        ) : null}
        {extras(index)}
      </div>
    );
  };
  const frame = cn('grid gap-0.5 bg-white', className);

  switch (layout.kind) {
    case 'single':
      return (
        <div className={cn('relative overflow-hidden bg-slate-200', className)} style={{ aspectRatio: String(layout.ratio) }}>
          <img
            src={pictures[0]?.src}
            alt={t('post.photoAlt', { name: author })}
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {extras(0)}
        </div>
      );
    case 'two-stacked':
      return <div className={cn(frame, 'grid-rows-2')}>{[0, 1].map((i) => tile(i, 'aspect-[16/9]'))}</div>;
    case 'two-side':
      return <div className={cn(frame, 'grid-cols-2')}>{[0, 1].map((i) => tile(i, 'aspect-[3/4]'))}</div>;
    case 'three-top':
      return (
        <div className={cn(frame, 'grid-cols-2')}>
          {tile(0, 'col-span-2 aspect-[3/2]')}
          {tile(1, 'aspect-square')}
          {tile(2, 'aspect-square')}
        </div>
      );
    case 'three-left':
      return (
        <div className={cn(frame, 'aspect-[10/9] grid-cols-[2fr_1fr] grid-rows-2')}>
          {tile(0, 'row-span-2')}
          {tile(1, '')}
          {tile(2, '')}
        </div>
      );
    case 'four':
      return <div className={cn(frame, 'grid-cols-2')}>{[0, 1, 2, 3].map((i) => tile(i, 'aspect-square'))}</div>;
    case 'five':
      return (
        <div className={cn(frame, 'grid-cols-6')}>
          {[0, 1].map((i) => tile(i, 'col-span-3 aspect-square'))}
          {[2, 3].map((i) => tile(i, 'col-span-2 aspect-square'))}
          {tile(GRID_MAX_TILES - 1, 'col-span-2 aspect-square', layout.more)}
        </div>
      );
  }
}

/** The pictures of the post page: every picture in full, one under the other, each in its own shape. */
export function PictureStack({ pictures, author, className }: MediaGridProps) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex flex-col gap-0.5 bg-white', className)}>
      {pictures.map((p, i) => (
        <img
          key={`${p.src}-${i}`}
          src={p.src}
          alt={t('post.photoOf', { number: i + 1, total: pictures.length, name: author })}
          loading={i === 0 ? undefined : 'lazy'}
          decoding="async"
          width={p.width ?? undefined}
          height={p.height ?? undefined}
          className="block max-h-[80dvh] w-full bg-slate-200 object-contain"
          style={p.width && p.height ? { aspectRatio: String(ratioOf(p)) } : undefined}
        />
      ))}
    </div>
  );
}
