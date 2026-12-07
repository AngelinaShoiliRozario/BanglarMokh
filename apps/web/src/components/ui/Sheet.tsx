import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useOverlay, useOverlayOpen } from '@/components/layout/overlay';
import { cn } from '@/lib/cn';
import { Fa } from './Fa';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Spoken title of the pop-up. */
  title: string;
  children: ReactNode;
  /**
   * A tall sheet whose content looks after its own padding and scrolling: a list that scrolls, with a bar that stays at the bottom
   * (the comments). The content should fill the sheet (`flex min-h-0 flex-1 flex-col`).
   */
  bare?: boolean;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** The things Tab can reach inside a sheet. Content marked `inert` (the preview of a post) is skipped. */
const reachable = (root: HTMLElement | null): HTMLElement[] => Array.from(root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((node) => !node.closest('[inert]'));

/** The sheets that are open now, last one on top. A sheet on top of another sheet (a "Are you sure?" over the comments) is the only one that reacts to Escape and Tab. */
const openSheets: symbol[] = [];

/**
 * A bottom sheet, drawn like the pop-ups of the design: dark veil, a white card that rises from the bottom with 28px top corners,
 * a small grab handle and a round 44px close button at the top right. Keyboard friendly: Escape closes it, Tab stays inside it, and focus goes back
 * to the button that opened it. The screen behind it cannot be reached while it is open.
 */
export function Sheet({ open, onClose, title, children, bare = false }: SheetProps) {
  const { t } = useTranslation();
  const { root } = useOverlay();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const token = useRef(Symbol('sheet'));
  // The newest onClose is kept here, so a parent that draws again (a new comment arrived) does not restart the focus handling below.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useOverlayOpen(open);

  useEffect(() => {
    if (!open) return undefined;
    const mine = token.current;
    openSheets.push(mine);
    opener.current = document.activeElement;
    const el = panel.current;
    // Focus starts on the content, not on the close button, so a stray Enter key never closes or confirms by accident.
    // A sheet can say where focus should start by marking one element with data-autofocus (the comment box).
    const all = reachable(el ?? null);
    // A tall sheet with a list (the comments) starts on the sheet itself, so opening it to read never opens the phone's keyboard.
    const start = all.find((node) => node.hasAttribute('data-autofocus')) ?? (bare ? el : (all.find((node) => !node.hasAttribute('data-sheet-close')) ?? all[0]));
    // preventScroll: when the sheet opens it is still below the screen (it slides up). A plain focus() makes the browser scroll
    // the whole app up to show it, and the screen jumps. The sheet comes into view by itself, so no scrolling is needed.
    start?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (openSheets[openSheets.length - 1] !== mine) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = reachable(el);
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
      const at = openSheets.lastIndexOf(mine);
      if (at >= 0) openSheets.splice(at, 1);
      // Back to the button that opened the sheet. It is already on the screen, so the list behind must not move.
      if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open || !root) return null;
  return createPortal(
    <div className="bm-veil pointer-events-auto absolute inset-0 flex items-end justify-center" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'bm-sheet-in relative w-full rounded-t-[28px] bg-white pt-3 outline-none',
          bare ? 'flex h-[88%] flex-col overflow-hidden' : 'max-h-[92%] overflow-y-auto px-5 pb-6',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden="true" className="mx-auto mb-3.5 h-1 w-10 flex-none rounded-sm bg-line-2" />
        <button
          type="button"
          data-sheet-close=""
          aria-label={t('common.close')}
          onClick={onClose}
          className="absolute right-4 top-[22px] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-lg text-slate-900 hover:bg-slate-200"
        >
          <Fa name="xmark" strokeWidth={2.4} />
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
