import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Fa, type SolidIcon } from './Fa';

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}

/** A choice button with a clear selected state (cities, topics, districts). Round, 40px high, green when chosen (design). */
export function Chip({ selected, onSelect, children, className, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'inline-flex h-10 items-center justify-center gap-1.5 rounded-full border-[1.5px] px-4 text-sm font-bold transition-colors',
        selected ? 'border-ptGreen-600 bg-ptGreen-600 text-white' : 'border-line-2 bg-white text-slate-900 hover:bg-slate-50',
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
  /** A small picture before the words (for example the job type). It is decoration only: the words carry the meaning. */
  icon?: SolidIcon;
}

interface FilterPillsProps<T extends string> {
  options: readonly PillOption<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
  /** Extra classes for every pill. */
  pillClassName?: string;
  /** Look of the pills that are not chosen. Default is light grey, for white screens. On the grey feed use white. */
  idleClassName?: string;
  /** "facebook": the chips of a Facebook filter bar, 36px high, grey, and a light green tint when chosen. */
  look?: 'design' | 'facebook';
}

/** The round filter tabs of the design (Requests, Suggestions, Your friends): green when chosen, light grey otherwise. */
export function FilterPills<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  pillClassName,
  idleClassName = 'bg-slate-100 text-slate-900 hover:bg-slate-200',
  look = 'design',
}: FilterPillsProps<T>) {
  const fb = look === 'facebook';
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
            className={cn(
              'inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 transition-colors',
              fb ? 'h-9 text-[15px] font-semibold' : 'h-10 text-sm font-extrabold',
              fb ? (on ? 'bg-brand-tint text-ptGreen-700' : 'bg-slate-200 text-ink hover:bg-slate-300') : on ? 'bg-ptGreen-600 text-white' : idleClassName,
              pillClassName,
            )}
          >
            {o.icon && <Fa name={o.icon} strokeWidth={2.2} className="text-base" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

interface SegmentOption<T extends string> extends PillOption<T> {
  /** A small red number after the words (for example new friend requests). Nothing is drawn for 0. It is picture only: `ariaLabel` says it in words. */
  badge?: number;
  /** What a screen reader says for the button while the badge shows ("Friends, 2 new requests"), so the number is read once and in words. */
  ariaLabel?: string;
}

interface SegmentedProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}

/** The segmented tab control of the design: a grey track, the chosen tab is a white card with green letters. */
export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-[14px] bg-slate-100 p-[3px] text-sm">
      {options.map((o) => {
        const on = o.id === value;
        const badge = o.badge ?? 0;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            aria-label={badge > 0 ? o.ariaLabel : undefined}
            onClick={() => onChange(o.id)}
            className={cn('inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[11px] px-1.5 py-1 text-center leading-tight transition-colors', on ? 'bg-white font-extrabold text-ptGreen-600 shadow-pop' : 'font-bold text-slate-600')}
          >
            {o.icon && <Fa name={o.icon} strokeWidth={2.2} className="text-base" />}
            {o.label}
            {badge > 0 && (
              <span aria-hidden="true" className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ptRed-500 px-1 text-[11px] font-extrabold leading-none text-white">
                {badge > 9 ? '9+' : badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
