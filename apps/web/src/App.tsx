import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PhoneFrame } from '@/components/layout/PhoneFrame';
import { queryClient } from '@/lib/query-client';
import { useSession } from '@/lib/session';
import { AppRoutes } from './routes';

export function App() {
  const boot = useSession((s) => s.boot);

  // On start, quietly restore the login from the refresh cookie (if this browser logged in before).
  useEffect(() => {
    void boot();
  }, [boot]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <PhoneFrame>
            <AppRoutes />
          </PhoneFrame>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
