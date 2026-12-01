import { Component, type ErrorInfo, type ReactNode } from 'react';
import i18n from '@/i18n';

interface State {
  failed: boolean;
}

/**
 * If a screen crashes, show a calm message instead of a white page.
 * Nothing about the error is shown to the person, and nothing is sent anywhere.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-white px-8 text-center">
        <h1 className="m-0 text-[22px] font-extrabold">{i18n.t('shell.boundary.title')}</h1>
        <p className="m-0 max-w-sm text-[15px] leading-[22px] text-muted">{i18n.t('shell.boundary.body')}</p>
        <button type="button" onClick={() => window.location.reload()} className="h-12 rounded-2xl bg-brand px-6 text-[15px] font-bold text-white">
          {i18n.t('shell.boundary.reload')}
        </button>
      </div>
    );
  }
}
