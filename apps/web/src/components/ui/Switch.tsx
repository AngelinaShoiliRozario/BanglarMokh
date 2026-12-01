import { cn } from '@/lib/cn';

interface SwitchProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  /** Spoken name of the switch. */
  label: string;
  disabled?: boolean;
  className?: string;
}

/** On/off switch, 52 x 32 like the design. */
export function Switch({ checked, onChange, label, disabled, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative h-8 w-[52px] flex-none rounded-2xl transition-colors disabled:opacity-50', checked ? 'bg-brand' : 'bg-ring', className)}
    >
      <span className={cn('absolute top-[3px] h-[26px] w-[26px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-all', checked ? 'left-[23px]' : 'left-[3px]')} />
    </button>
  );
}
