import { Outlet, Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { Screen } from '@/components/layout/Screen';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/States';
import { brand } from '@/brand';
import { useSession } from '@/lib/session';

function Splash() {
  const { t } = useTranslation();
  return (
    <Screen role="status" className="items-center justify-center gap-4 bg-white">
      <Logo height={64} label={brand.name} />
      <Spinner />
      <span className="sr-only-label">{t('auth.session.checking', { app: brand.name })}</span>
    </Screen>
  );
}

function OfflineScreen() {
  const { t } = useTranslation();
  const boot = useSession((s) => s.boot);
  return (
    <Screen className="items-center justify-center gap-4 bg-white px-8 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-page text-muted">
        <WifiOff size={30} aria-hidden="true" />
      </span>
      <h1 className="m-0 text-[22px] font-extrabold">{t('auth.session.offlineTitle')}</h1>
      <p className="m-0 text-[15px] leading-[22px] text-muted">{t('auth.session.offlineBody', { app: brand.name })}</p>
      <Button size="lg" onClick={() => void boot()}>
        {t('common.retry')}
      </Button>
    </Screen>
  );
}

/** Welcome, Login and Verify: only for people who are NOT logged in. */
export function PublicOnly() {
  const status = useSession((s) => s.status);
  const me = useSession((s) => s.me);
  if (status === 'booting') return <Splash />;
  if (status === 'offline') return <OfflineScreen />;
  if (status === 'authenticated') return <Navigate to={me?.onboarded ? '/' : '/setup'} replace />;
  return <Outlet />;
}

/** Everything inside needs a login. */
export function RequireAuth() {
  const status = useSession((s) => s.status);
  const location = useLocation();
  if (status === 'booting') return <Splash />;
  if (status === 'offline') return <OfflineScreen />;
  if (status === 'anonymous') return <Navigate to="/welcome" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Everything inside needs a finished profile (name and city). */
export function RequireProfile() {
  const me = useSession((s) => s.me);
  if (me && !me.onboarded) return <Navigate to="/setup" replace />;
  return <Outlet />;
}
