import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useOverlay, useOverlayOpen } from '@/components/layout/overlay';
import { Fa } from './Fa';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Spoken title of the pop-up. */
  title: string;
  children: ReactNode;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * A bottom sheet, drawn like the pop-ups of the design: dark veil, white card with 24px corners and 20px padding,
 * and a round close button at the top right. Keyboard friendly: Escape closes it, Tab stays inside it, and focus goes back
 * to the button that opened it. The screen behind it cannot be reached while it is open.
 */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const { t } = useTranslation();
  const { root } = useOverlay();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useOverlayOpen(open);

  useEffect(() => {
    if (!open) return undefined;
    opener.current = document.activeElement;
    const el = panel.current;
    // Focus starts on the content, not on the close button, so a stray Enter key never closes or confirms by accident.
    const all = Array.from(el?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    (all.find((node) => !node.hasAttribute('data-sheet-close')) ?? all[0])?.focus();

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
    <div className="bm-fade-in pointer-events-auto absolute inset-0 flex items-end justify-center bg-black/60 p-3" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bm-sheet-in relative max-h-full w-full overflow-y-auto rounded-3xl bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          data-sheet-close=""
          aria-label={t('common.close')}
          onClick={onClose}
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
        >
          <Fa name="xmark" />
        </button>
        <h2 id={titleId} className="sr-only-label">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    root,
  );
}
