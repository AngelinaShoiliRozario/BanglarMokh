import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * The look of every form box in the Jobs and Services portals, the same as the boxes of the Culture bg design
 * (48px high, 12px corners, a thin warm-grey line, a white fill, 14px semibold letters). The line turns green when the box is in use.
 * (On an iPhone, styles/index.css makes every box 16px, because iOS zooms the whole page when you tap a box with smaller letters.)
 */
export const FIELD =
  'h-12 w-full rounded-xl border border-line-2 bg-white px-3.5 text-sm font-semibold text-ink placeholder:font-medium placeholder:text-placeholder focus:border-brand focus:outline-hidden focus:ring-1 focus:ring-brand disabled:opacity-60';

/** The same box for a text area: a tall box has no fixed height, and it needs room above and below the letters. */
export const AREA = cn(FIELD, 'h-auto py-3 leading-snug');

/** A white box. Every box is white now, the name is kept for the pop-ups that already use it. */
export const FIELD_WHITE = FIELD;

/** The pill-shaped box of the question rows (ask a question, write an answer). */
export const ROUND_FIELD =
  'h-11 min-w-0 flex-1 rounded-full border border-line-2 bg-white px-4 text-sm font-medium text-ink placeholder:text-placeholder focus:border-brand focus:outline-hidden focus:ring-1 focus:ring-brand';

interface InputProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

interface FieldProps {
  label: string;
  /** The design shows some boxes with only a placeholder. The label is then kept for screen readers only. */
  hideLabel?: boolean;
  /** Less space between the label and the box (used in the two-column forms). */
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
      <label htmlFor={id} className={hideLabel ? 'sr-only-label' : cn('block text-xs font-bold text-muted', tight ? 'mb-1' : 'mb-1.5')}>
        {label}
      </label>
      {children({ id, 'aria-describedby': note ? noteId : undefined, 'aria-invalid': error ? true : undefined })}
      {note && (
        <p id={noteId} role={error ? 'alert' : undefined} className={cn('mt-1.5 text-xs leading-snug', error ? 'font-semibold text-ptRed-600' : 'text-muted-2')}>
          {note}
        </p>
      )}
    </div>
  );
}
