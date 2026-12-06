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
 * The search box of the design: 44px high, fully round, warm grey, a search icon on the left and a clear button.
 * The letters are the design's 14px. (On an iPhone, styles/index.css makes every box 16px, so iOS does not zoom the page.)
 */
export function SearchField({ value, onChange, label, placeholder, autoFocus, maxLength = 40, className }: SearchFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={cn('relative', className)}>
      <Fa name="magnifying-glass" strokeWidth={2.2} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-slate-600" />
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
          'h-11 w-full rounded-full bg-slate-100 pl-[42px] text-sm text-slate-900 placeholder:text-slate-500 focus:outline-hidden focus:ring-2 focus:ring-ptGreen-600/40 [&::-webkit-search-cancel-button]:hidden',
          value ? 'pr-11' : 'pr-4',
        )}
      />
      {value && (
        <button type="button" aria-label={t('common.clear')} onClick={() => onChange('')} className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-sm text-slate-600 hover:bg-slate-200">
          <Fa name="xmark" strokeWidth={2.2} />
        </button>
      )}
    </div>
  );
}
