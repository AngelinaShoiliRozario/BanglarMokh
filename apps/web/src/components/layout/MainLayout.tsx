import { Outlet } from 'react-router';
import { BottomNav } from './BottomNav';

/** Layout for the four main screens: the page on top, the five-button bar at the bottom. */
export function MainLayout() {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <Outlet />
      </div>
      <BottomNav />
    </>
  );
}
