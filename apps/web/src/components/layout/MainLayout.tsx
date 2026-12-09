import { Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Segmented } from '@/components/ui/Chip';
import { paths } from '@/lib/paths';
import { useHideOnScroll } from '@/lib/use-hide-on-scroll';
import { BottomNav } from './BottomNav';
import { HomeHeader } from './HomeHeader';

/**
 * Jobs, Services and the company portal share one more thing: the switch between the person's own view and the
 * company (employer) portal. It sits right under the header, so the home feed keeps the clean look of the design.
 */
function ModeSwitch({ company }: { company: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="relative z-20 flex-none border-b border-line bg-white px-4 pb-2.5 pt-1.5">
      <Segmented
        label={t('shell.mode.group')}
        value={company ? 'company' : 'worker'}
        onChange={(id) => navigate(id === 'company' ? paths.company : paths.jobs)}
        options={[
          { id: 'worker', label: t('shell.mode.worker'), icon: 'user' },
          { id: 'company', label: t('shell.mode.company'), icon: 'building' },
        ]}
      />
    </div>
  );
}

/**
 * Layout of the home screen (feed, Jobs, Services and the company portal): the thin header row on top (logo, search, bell, your photo),
 * the screen in the middle. The feed is the plain home; Jobs, Services and the company portal also get the mode switch.
 * The header folds away while the person scrolls down the screen below, and comes back when they scroll up.
 * Where to go next (Home, Community, Chat, Jobs, Services) is the bottom bar of MainLayout.
 */
export function HomeLayout() {
  const { pathname } = useLocation();
  const company = pathname === paths.company;
  const feed = pathname === paths.home;
  const { ref, hidden } = useHideOnScroll<HTMLDivElement>(pathname);
  return (
    <>
      <HomeHeader hidden={hidden} />
      {!feed && <ModeSwitch company={company} />}
      <div ref={ref} className="flex min-h-0 flex-1 flex-col">
        <Outlet />
      </div>
    </>
  );
}

/**
 * Layout of the main screens: the screen fills the space, the one five-button bar sits at the bottom
 * (Home, Community, Chat, Jobs, Services; the company portal has none).
 */
export function MainLayout() {
  const { pathname } = useLocation();
  const company = pathname === paths.company;
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <Outlet />
      </div>
      {!company && <BottomNav />}
    </>
  );
}
