import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ToastHost } from '@/components/ui/Toast';
import { OverlayContext } from './overlay';

/**
 * On a phone the app fills the screen. On a computer it is a centered phone-shaped column (440px wide, rounded 32px,
 * a thin line and a soft shadow) on a light warm-grey page, like the boards of the design. Pop-ups are drawn inside this frame.
 */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const report = useCallback((delta: 1 | -1) => setOpenCount((n) => Math.max(0, n + delta)), []);
  const value = useMemo(() => ({ root, report }), [root, report]);

  return (
    <OverlayContext.Provider value={value}>
      <div className="flex min-h-dvh items-start justify-center sm:py-4">
        <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-slate-100 sm:h-[min(900px,calc(100dvh-32px))] sm:max-w-[440px] sm:rounded-[32px] sm:border sm:border-slate-300 sm:shadow-[0_24px_60px_rgba(21,32,27,0.18)]">
          <a href="#main" className="sr-only-label focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
            {t('common.skipToContent')}
          </a>
          <div id="main" className="flex min-h-0 flex-1 flex-col" inert={openCount > 0}>
            {children}
          </div>
          <ToastHost />
          <div ref={setRoot} className="pointer-events-none absolute inset-0 z-50" />
        </div>
      </div>
    </OverlayContext.Provider>
  );
}
