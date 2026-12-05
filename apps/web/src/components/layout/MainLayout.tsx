import { Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Fa } from '@/components/ui/Fa';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { AppHeader } from './AppHeader';
import { BottomNav } from './BottomNav';

/** The thin dark strip at the top: switch between the person's own view and the company (employer) portal. */
function RoleStrip({ company }: { company: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pill = (on: boolean) => cn('rounded-full px-2.5 py-0.5 transition', on ? 'bg-ptGreen-600 font-bold text-white' : 'font-semibold text-slate-300 hover:text-white');
  return (
    <div className="relative z-40 flex flex-none items-center justify-between bg-slate-900 px-3 py-1.5 text-[11px] text-white">
      <span className="flex items-center gap-1 font-medium text-slate-400">
        <Fa name="layer-group" className="text-emerald-400" /> {t('shell.mode.label')}
      </span>
      <div role="group" aria-label={t('shell.mode.group')} className="flex items-center rounded-full bg-slate-800 p-0.5">
        <button type="button" aria-pressed={!company} onClick={() => navigate(paths.home)} className={pill(!company)}>
          <span aria-hidden="true">👤 </span>
          {t('shell.mode.worker')}
        </button>
        <button type="button" aria-pressed={company} onClick={() => navigate(paths.company)} className={pill(company)}>
          <span aria-hidden="true">🏢 </span>
          {t('shell.mode.company')}
        </button>
      </div>
    </div>
  );
}

/**
 * Layout of the main screens (Home, Jobs, Services, Chat, CV/Profile, and the company portal):
 * the mode strip and the white header on top, the screen in the middle, the five-button bar at the bottom.
 * The company portal has no bottom bar, like the design.
 */
export function MainLayout() {
  const { pathname } = useLocation();
  const company = pathname === paths.company;
  return (
    <>
      <RoleStrip company={company} />
      <AppHeader />
      <div className="flex min-h-0 flex-1 flex-col">
        <Outlet />
      </div>
      {!company && <BottomNav />}
    </>
  );
}
