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
        'inline-flex h-11 items-center justify-center rounded-full border-[1.5px] px-4 text-[14px] font-bold transition-colors',
        selected ? 'border-brand bg-brand text-white' : 'border-line-2 bg-white text-ink',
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

/** The green pill filters on Groups, Chats, Friends and Profile. */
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
            className={cn('h-[38px] flex-none rounded-full px-3.5 text-[14px] font-extrabold transition-colors', on ? 'bg-brand text-white' : 'bg-page text-ink', pillClassName)}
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

/** The white-on-grey tab control at the top of the feed (Community | Jobs | Services). */
export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-[14px] bg-page p-[3px]">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={cn('h-11 flex-1 rounded-[11px] text-[14px] transition-colors', on ? 'bg-white font-extrabold text-brand shadow-pop' : 'font-bold text-muted')}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
