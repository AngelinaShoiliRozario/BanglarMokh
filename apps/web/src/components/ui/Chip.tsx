import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}

/** A choice button with a clear selected state (cities, topics, districts). */
export function Chip({ selected, onSelect, children, className, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'inline-flex min-h-9 items-center justify-center rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors',
        selected ? 'border-ptGreen-600 bg-ptGreen-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

interface PillOption<T extends string> {
  id: T;
  label: string;
}

interface FilterPillsProps<T extends string> {
  options: readonly PillOption<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
  /** Extra classes for every pill. The design uses a slightly different size on each screen. */
  pillClassName?: string;
}

/** The small filter buttons (design: dark when chosen, light grey otherwise). */
export function FilterPills<T extends string>({ options, value, onChange, label, className, pillClassName }: FilterPillsProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('no-scrollbar flex gap-2 overflow-x-auto', className)}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={cn('min-h-8 flex-none rounded-lg px-3 py-1 text-[11px] transition-colors', on ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 font-semibold text-slate-600 hover:bg-slate-200', pillClassName)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

interface SegmentedProps<T extends string> {
  options: readonly PillOption<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}

/** The white-on-grey tab control of the design (slate-100 track, white chosen tab). */
export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={cn('flex-1 rounded-lg py-2 transition-colors', on ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
