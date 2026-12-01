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

/** Drawn once by the phone frame. Screen readers read it politely. */
export function ToastHost() {
  const message = useToast((s) => s.message);
  const kind = useToast((s) => s.kind);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-24 flex justify-center px-4" role="status" aria-live="polite">
      {message && (
        <div
          key={message}
          className={`bm-fade-in pointer-events-auto max-w-full rounded-2xl px-4 py-3 text-[14px] font-semibold leading-5 text-white shadow-float ${kind === 'error' ? 'bg-accent-dark' : 'bg-ink'}`}
        >
          {message}
        </div>
      )}
    </div>
  );
}
