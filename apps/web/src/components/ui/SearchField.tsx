import { Search, X } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';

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

/** A rounded search box with a clear button. */
export function SearchField({ value, onChange, label, placeholder, autoFocus, maxLength = 40, className }: SearchFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={cn('relative', className)}>
      <Search size={18} strokeWidth={2.2} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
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
        className={cn('h-11 w-full rounded-full bg-page pl-[42px] text-[14px] outline-none [&::-webkit-search-cancel-button]:hidden', value ? 'pr-11' : 'pr-4')}
      />
      {value && (
        <button
          type="button"
          aria-label={t('common.clear')}
          onClick={() => onChange('')}
          className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-muted-2"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
