import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { Fa } from './Fa';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Spoken name of the box. */
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  maxLength?: number;
  className?: string;
}

/**
 * The search box of the design: slate-100, rounded-xl, small search icon on the left and a clear button.
 * The letters are the design's 12px. (On an iPhone, styles/index.css makes every box 16px, so iOS does not zoom the page.)
 */
export function SearchField({ value, onChange, label, placeholder, autoFocus, maxLength = 40, className }: SearchFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={cn('relative', className)}>
      <Fa name="magnifying-glass" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500" />
      <label htmlFor={id} className="sr-only-label">
        {label}
      </label>
      <input
        id={id}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        autoFocus={autoFocus}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder ?? label}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'w-full rounded-xl bg-slate-100 py-2 pl-8 text-xs text-slate-800 placeholder:text-slate-500 focus:outline-hidden focus:ring-1 focus:ring-ptGreen-600 [&::-webkit-search-cancel-button]:hidden',
          value ? 'pr-9' : 'pr-3',
        )}
      />
      {value && (
        <button type="button" aria-label={t('common.clear')} onClick={() => onChange('')} className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-xs text-slate-500 hover:bg-slate-200">
          <Fa name="xmark" />
        </button>
      )}
    </div>
  );
}
