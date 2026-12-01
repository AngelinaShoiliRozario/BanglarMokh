import { createContext, useContext, useEffect } from 'react';

/**
 * Pop-ups (sheets, toasts) are drawn inside the phone frame, not on the whole browser window.
 * The frame registers its overlay layer here; the sheet reports when it is open so the screen behind
 * can be switched off for keyboards and screen readers.
 */
export interface OverlayContextValue {
  root: HTMLElement | null;
  /** Called with +1 when a sheet opens and -1 when it closes. */
  report: (delta: 1 | -1) => void;
}

export const OverlayContext = createContext<OverlayContextValue>({ root: null, report: () => {} });

export function useOverlay(): OverlayContextValue {
  return useContext(OverlayContext);
}

/** While `open` is true the content behind the sheet is not reachable (inert). */
export function useOverlayOpen(open: boolean): void {
  const { report } = useOverlay();
  useEffect(() => {
    if (!open) return undefined;
    report(1);
    return () => report(-1);
  }, [open, report]);
}
