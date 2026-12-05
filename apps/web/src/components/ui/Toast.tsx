import { create } from 'zustand';

interface ToastState {
  message: string | null;
  kind: 'info' | 'error';
  id: number;
  show: (message: string, kind?: 'info' | 'error') => void;
  clear: () => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Tiny global message: toast.show('Saved'). Disappears by itself. */
export const useToast = create<ToastState>((set) => ({
  message: null,
  kind: 'info',
  id: 0,
  show: (message, kind = 'info') => {
    clearTimeout(timer);
    set((s) => ({ message, kind, id: s.id + 1 }));
    timer = setTimeout(() => set({ message: null }), kind === 'error' ? 5000 : 3000);
  },
  clear: () => set({ message: null }),
}));

export const toast = {
  show: (message: string) => useToast.getState().show(message, 'info'),
  error: (message: string) => useToast.getState().show(message, 'error'),
};

/** Drawn once by the phone frame, near the top like the design. Screen readers read it politely. */
export function ToastHost() {
  const message = useToast((s) => s.message);
  const kind = useToast((s) => s.kind);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-24 z-50 flex justify-center px-4" role="status" aria-live="polite">
      {message && (
        <div
          key={message}
          className={`bm-fade-in pointer-events-auto flex max-w-full items-center gap-2 rounded-[22px] px-4 py-2.5 text-center text-xs font-semibold leading-snug text-white shadow-xl ${kind === 'error' ? 'bg-ptRed-600' : 'bg-slate-900/95'}`}
        >
          {message}
        </div>
      )}
    </div>
  );
}
