import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ToastHost } from '@/components/ui/Toast';
import { OverlayContext } from './overlay';

/**
 * On a phone the app fills the screen. On a computer it is a centered phone-shaped column with a dark
 * border, exactly like the design (440px wide, rounded 38px, 6px slate-900 border). Pop-ups are drawn inside this frame.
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
        <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-slate-100 sm:h-[min(900px,calc(100dvh-32px))] sm:max-w-[440px] sm:rounded-[38px] sm:border-[6px] sm:border-slate-900 sm:shadow-2xl">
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
