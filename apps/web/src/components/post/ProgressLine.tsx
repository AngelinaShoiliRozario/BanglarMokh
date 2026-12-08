import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/cn';
import { clock } from '@/lib/format';

/** Where a finger is on the line, from 0 (start) to 1 (end). */
export function fractionAt(clientX: number, rect: { left: number; width: number }): number {
  if (!(rect.width > 0)) return 0;
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}

const KEY_STEP_SECONDS = 5;
const clampPercent = (value: number) => Math.min(100, Math.max(0, value));

/**
 * The line of a video that is only a picture: 3px tall, at the bottom edge of the box (the feed). It is hidden from screen readers.
 */
export function ProgressHairline({ current, duration, className }: { current: number; duration: number; className?: string }) {
  const percent = duration > 0 ? clampPercent((current / duration) * 100) : 0;
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/30', className)}>
      <div className="h-full bg-white" style={{ width: `${percent}%` }} />
    </div>
  );
}

interface ProgressLineProps {
  /** Seconds played. */
  current: number;
  /** Length in seconds. 0 when it is not known yet. */
  duration: number;
  /** Screen reader name, for example "Video position". */
  label: string;
  onSeek: (seconds: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  className?: string;
}

/**
 * The thin line of the full-screen player (Change 3). One line, 3px tall, with an invisible 24px strip around it so a finger can find it.
 * It grows to 7px while a finger is on it, and the time shows only while dragging. Touch, mouse and pen all work (pointer events),
 * and the arrow keys move it by 5 seconds, so it is a real slider for keyboards and screen readers too.
 */
export function ProgressLine({ current, duration, label, onSeek, onScrubStart, onScrubEnd, className }: ProgressLineProps) {
  const strip = useRef<HTMLDivElement>(null);
  /** Where the finger is (0 to 1) while it is down, otherwise null. */
  const [drag, setDrag] = useState<number | null>(null);
  const known = duration > 0;
  const shown = drag !== null ? drag * duration : current;
  const percent = known ? clampPercent((shown / duration) * 100) : 0;

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const rect = strip.current?.getBoundingClientRect();
    if (!rect) return;
    const fraction = fractionAt(event.clientX, rect);
    setDrag(fraction);
    onSeek(fraction * duration);
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (!known || (event.pointerType === 'mouse' && event.button !== 0)) return;
    strip.current?.setPointerCapture?.(event.pointerId);
    onScrubStart?.();
    move(event);
  };
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    strip.current?.releasePointerCapture?.(event.pointerId);
    setDrag(null);
    onScrubEnd?.();
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!known) return;
    const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? KEY_STEP_SECONDS : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -KEY_STEP_SECONDS : 0;
    if (step !== 0) onSeek(Math.min(Math.max(0, current + step), Math.max(0, duration - 0.1)));
    else if (event.key === 'Home') onSeek(0);
    else if (event.key === 'End') onSeek(Math.max(0, duration - 0.1));
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={strip}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={`${clock(shown)} / ${clock(duration)}`}
      aria-disabled={!known}
      onPointerDown={start}
      onPointerMove={(event) => drag !== null && move(event)}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={key}
      className={cn('absolute inset-x-0 bottom-0 z-10 h-6 touch-none select-none outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white', className)}
    >
      <div className={cn('absolute inset-x-0 bottom-0 bg-white/30 transition-[height] duration-150 motion-reduce:transition-none', drag !== null ? 'h-[7px]' : 'h-[3px]')}>
        <div className="h-full bg-white" style={{ width: `${percent}%` }} />
      </div>
      {drag !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 -translate-x-1/2 rounded-md bg-black/70 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white"
          style={{ left: `${Math.min(88, Math.max(12, percent))}%` }}
        >
          {clock(shown)} / {clock(duration)}
        </div>
      )}
    </div>
  );
}
