import type { ReactNode } from 'react';

/** The look of a text box on the edit screens. */
export const FIELD = 'h-12 w-full rounded-xl border border-line-2 bg-white px-3.5 text-sm font-semibold outline-none focus:border-brand';

/** A label above a box, and a small hint under it. */
export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-bold text-muted">
        {label}
      </label>
      {children}
      {hint && <span className="text-[11px] text-muted-2">{hint}</span>}
    </div>
  );
}
