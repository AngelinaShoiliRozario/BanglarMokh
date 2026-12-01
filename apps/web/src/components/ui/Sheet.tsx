import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useOverlay, useOverlayOpen } from '@/components/layout/overlay';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Spoken title of the pop-up. */
  title: string;
  children: ReactNode;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * A bottom sheet. Keyboard friendly: Escape closes it, Tab stays inside it, and focus goes back
 * to the button that opened it. The screen behind it cannot be reached while it is open.
 */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const { root } = useOverlay();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useOverlayOpen(open);

  useEffect(() => {
    if (!open) return undefined;
    opener.current = document.activeElement;
    const el = panel.current;
    el?.querySelector<HTMLElement>(FOCUSABLE)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [open, onClose]);

  if (!open || !root) return null;
  return createPortal(
    <div className="bm-fade-in pointer-events-auto absolute inset-0 flex items-end bg-night/70" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bm-sheet-in w-full rounded-t-[28px] bg-white px-6 pb-7 pt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ring" aria-hidden="true" />
        <h2 id={titleId} className="sr-only-label">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    root,
  );
}
