import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * The look of every form box in the Jobs and Services portals (design: rounded-xl, slate border, slate-50 fill, small bold text).
 * These are exactly the design's 12px letters. (On an iPhone, styles/index.css makes every box 16px,
 * because iOS zooms the whole page when you tap a box with smaller letters.)
 */
export const FIELD =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-500 focus:border-ptGreen-600 focus:outline-hidden focus:ring-1 focus:ring-ptGreen-600 disabled:opacity-60';

/** The same box for a text area: tall boxes need the normal padding on every size. */
export const AREA = cn(FIELD, 'py-2 leading-snug');

/** A white box (the design uses it inside pop-ups). */
export const FIELD_WHITE = cn(FIELD, 'bg-white');

/** The pill-shaped box of the question rows (ask a question, write an answer). Same letters as FIELD. */
export const ROUND_FIELD =
  'min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-500 focus:border-ptGreen-600 focus:outline-hidden focus:ring-1 focus:ring-ptGreen-600';

interface InputProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

interface FieldProps {
  label: string;
  /** The design shows some boxes with only a placeholder. The label is then kept for screen readers only. */
  hideLabel?: boolean;
  /** Less space between the label and the box (the CV card of the design uses mb-0.5 instead of mb-1). */
  tight?: boolean;
  hint?: string;
  error?: string | null;
  className?: string;
  /** Receives the id and the aria attributes. Spread them on the input. */
  children: (props: InputProps) => ReactNode;
}

/** A label above a box, plus a small hint or error line below it. The label, hint and error are linked for screen readers. */
export function Field({ label, hideLabel = false, tight = false, hint, error, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint;
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only-label' : cn('block font-semibold text-slate-600', tight ? 'mb-0.5' : 'mb-1')}>
        {label}
      </label>
      {children({ id, 'aria-describedby': note ? noteId : undefined, 'aria-invalid': error ? true : undefined })}
      {note && (
        <p id={noteId} role={error ? 'alert' : undefined} className={cn('mt-1 text-[11px] leading-snug', error ? 'font-semibold text-ptRed-600' : 'text-slate-500')}>
          {note}
        </p>
      )}
    </div>
  );
}
