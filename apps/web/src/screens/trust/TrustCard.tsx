import { Check, Circle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type Tone = 'good' | 'wait' | 'bad' | 'plain';

const TONES: Record<Tone, string> = {
  good: 'bg-brand-tint text-ptGreen-700',
  wait: 'bg-amber-50 text-amber-900',
  bad: 'bg-ptRed-50 text-ptRed-600',
  plain: 'bg-slate-100 text-slate-700',
};

/** A small round label with the state of a check ("Checked", "Waiting for a checker"). The words carry the meaning, the colour only helps. */
export function StatusChip({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex min-h-7 items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold leading-tight', TONES[tone], className)}>{children}</span>;
}

interface TrustCardProps {
  icon: ReactNode;
  title: string;
  chip?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** One white card of a check: a green icon, the name, the state, then the words and buttons for it. */
export function TrustCard({ icon, title, chip, children, className }: TrustCardProps) {
  return (
    <section aria-label={title} className={cn('rounded-2xl bg-white p-3.5 shadow-sm', className)}>
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-brand-tint text-ptGreen-600">
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <h2 className="m-0 break-words text-base font-extrabold leading-snug text-ink">{title}</h2>
          {chip}
        </div>
      </header>
      <div className="mt-3 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

/** A thin bar with the words "3 of 4 done" in the label. Screen readers get the numbers too. */
export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const part = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <p className="m-0 mb-1.5 text-sm font-extrabold text-ink">{label}</p>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label} className="h-2.5 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-ptGreen-600 transition-[width]" style={{ width: `${part}%` }} />
      </div>
    </div>
  );
}

/** A list of things with a tick (done) or an empty circle (not yet). */
export function Checklist({ items }: { items: { key: string; label: string; done: boolean; doneLabel: string; todoLabel: string }[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {items.map((item) => (
        <li key={item.key} className="flex min-h-8 items-center gap-2.5 text-sm font-semibold text-ink">
          {item.done ? <Check size={18} strokeWidth={3} aria-hidden="true" className="flex-none text-ptGreen-600" /> : <Circle size={18} strokeWidth={2} aria-hidden="true" className="flex-none text-placeholder" />}
          <span className="min-w-0 flex-1 break-words">{item.label}</span>
          <span className="sr-only-label">{item.done ? item.doneLabel : item.todoLabel}</span>
        </li>
      ))}
    </ul>
  );
}
