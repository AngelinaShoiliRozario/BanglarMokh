import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Fa, type SolidIcon } from './Fa';

interface NoteProps {
  /** A small icon on the left. It is only decoration. */
  icon?: SolidIcon;
  children: ReactNode;
  className?: string;
  /** Screen readers announce a "note" as extra advice. Pass null for a box that is plain text. */
  role?: 'note' | null;
}

/**
 * The soft yellow tip box of the Culture bg design (the tip at the bottom of "Report"): 14px corners, 13px letters,
 * dark brown text on a warm yellow. Every safety tip of the Jobs and Services screens uses it
 * ("Never pay in advance", "A real employer never asks for money"), so a warning always looks the same.
 */
export function Note({ icon, children, className, role = 'note' }: NoteProps) {
  return (
    <p role={role ?? undefined} className={cn('m-0 flex gap-2.5 rounded-[14px] bg-note p-3.5 text-[13px] leading-[19px] text-note-ink', className)}>
      {icon && <Fa name={icon} strokeWidth={2.2} className="mt-px flex-none text-[17px]" />}
      <span className="min-w-0">{children}</span>
    </p>
  );
}
