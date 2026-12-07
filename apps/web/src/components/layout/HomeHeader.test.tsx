import type { Counters } from '@banglarmokh/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { meApi } from '@/lib/api/endpoints';
import { countersKey } from '@/lib/api/hooks/counters';
import { paths } from '@/lib/paths';
import { loginAsMe, renderApp } from '@/test-utils';
import { HomeHeader } from './HomeHeader';
import { HomeLayout } from './MainLayout';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, meApi: { ...actual.meApi, counters: vi.fn() } };
});

const NONE: Counters = { notifications: 0, chats: 0, friendRequests: 0, jobs: 0, services: 0 };

/** Draws the header and waits until the numbers have arrived, so a test never looks too early. */
async function show(counters: Partial<Counters> = {}, route = '/') {
  vi.mocked(meApi.counters).mockResolvedValue({ ...NONE, ...counters });
  loginAsMe();
  const view = await renderApp(<HomeHeader />, route);
  await waitFor(() => expect(view.client.getQueryState(countersKey)?.status).toBe('success'));
  return view;
}

beforeEach(() => {
  vi.mocked(meApi.counters).mockReset();
});

describe('Home header', () => {
  it('has the three tabs Community, Jobs and Services, in order', async () => {
    await show();
    const tabs = within(screen.getByRole('navigation', { name: 'Sections' })).getAllByRole('link');
    expect(tabs.map((a) => a.textContent)).toEqual(['Community', 'Jobs', 'Services']);
    expect(tabs.map((a) => a.getAttribute('href'))).toEqual([paths.home, paths.jobs, paths.services]);
  });

  it('marks the tab of the page you are on, and only that one', async () => {
    await show({}, paths.services);
    expect(screen.getByRole('link', { name: 'Services' })).toHaveAttribute('aria-current', 'page');
    for (const other of ['Community', 'Jobs']) expect(screen.getByRole('link', { name: other })).not.toHaveAttribute('aria-current');
  });

  it('marks Community on the home feed', async () => {
    await show({}, paths.home);
    expect(screen.getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page');
  });

  it('the company portal belongs to the Jobs tab', async () => {
    await show({}, paths.company);
    expect(screen.getByRole('link', { name: 'Jobs' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Community' })).not.toHaveAttribute('aria-current');
  });

  it('shows no dot on the tabs when nothing is new', async () => {
    const { container } = await show();
    expect(container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
  });

  it('shows a small dot on Jobs and on Services when something is new there, and says it in words', async () => {
    const { container } = await show({ jobs: 2, services: 1 });
    expect(screen.getByRole('link', { name: 'Jobs, something new' })).toHaveAttribute('href', paths.jobs);
    expect(screen.getByRole('link', { name: 'Services, something new' })).toHaveAttribute('href', paths.services);
    // A dot has no number inside.
    const dots = container.querySelectorAll('nav span.bg-ptRed-500');
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(dot).toBeEmptyDOMElement();
  });

  it('a news dot never hides the real name of the tab: the plain name is still part of the label', async () => {
    await show({ jobs: 1 });
    expect(screen.getByRole('link', { name: /^Jobs/ })).toHaveAttribute('href', paths.jobs);
  });

  it('has the logo, search and notification buttons, and your picture leads to your own profile', async () => {
    await show();
    expect(screen.getByRole('link', { name: 'Go to the home screen' })).toHaveAttribute('href', paths.home);
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', paths.search);
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', paths.notifications);
    expect(screen.getByRole('link', { name: 'Your profile' })).toHaveAttribute('href', paths.myProfile);
  });

  it('puts the number of new notifications on the bell, and says it in words', async () => {
    await show({ notifications: 4 });
    const bell = screen.getByRole('link', { name: 'Notifications, 4 new' });
    expect(bell).toHaveTextContent('4');
    expect(bell).toHaveAttribute('href', paths.notifications);
  });

  it('writes "9+" on the bell for ten or more, but the spoken label keeps the real number', async () => {
    await show({ notifications: 25 });
    const bell = screen.getByRole('link', { name: 'Notifications, 25 new' });
    expect(bell).toHaveTextContent('9+');
    expect(bell).not.toHaveTextContent('25');
  });

  it('shows no number on the bell when nothing is new', async () => {
    await show();
    expect(screen.getByRole('link', { name: 'Notifications' })).not.toHaveTextContent(/\d/);
  });

  it('shows the three tabs normally: they can be reached', async () => {
    await show();
    expect(screen.getByRole('navigation', { name: 'Sections' }).closest('[inert]')).toBeNull();
  });

  it('can fold the three tabs away (while you scroll down): then Tab and screen readers skip them, but the logo row stays', async () => {
    vi.mocked(meApi.counters).mockResolvedValue(NONE);
    loginAsMe();
    await renderApp(<HomeHeader tabsHidden />);
    const nav = screen.getByRole('navigation', { name: 'Sections', hidden: true });
    expect(nav.closest('[inert]')).not.toBeNull();
    for (const name of ['Go to the home screen', 'Search', 'Notifications', 'Your profile']) {
      expect(screen.getByRole('link', { name }).closest('[inert]')).toBeNull();
    }
  });
});

describe('Home layout', () => {
  /** Makes the screen's list look 2000 px tall in a 600 px window, scrolled to `top`, and tells the page it scrolled at time `at`. */
  function scrollList(el: HTMLElement, top: number, at: number) {
    Object.defineProperty(el, 'scrollTop', { value: top, configurable: true });
    Object.defineProperty(el, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(el, 'clientHeight', { value: 600, configurable: true });
    const event = new Event('scroll');
    Object.defineProperty(event, 'timeStamp', { value: at });
    act(() => {
      el.dispatchEvent(event);
    });
  }

  it('folds the tabs away when the screen below is scrolled down, and brings them back when it is scrolled up', async () => {
    vi.mocked(meApi.counters).mockResolvedValue(NONE);
    loginAsMe();
    await renderApp(
      <Routes>
        <Route element={<HomeLayout />}>
          <Route path="/" element={<main data-testid="feed-list" />} />
        </Route>
      </Routes>,
    );
    const list = screen.getByTestId('feed-list');
    const tabs = () => screen.getByRole('navigation', { name: 'Sections', hidden: true });
    expect(tabs().closest('[inert]')).toBeNull();

    scrollList(list, 300, 0);
    scrollList(list, 360, 16);
    expect(tabs().closest('[inert]')).not.toBeNull();

    scrollList(list, 330, 1000);
    expect(tabs().closest('[inert]')).toBeNull();
  });
});
