import type { Counters } from '@banglarmokh/contracts';
import { act, screen, waitFor } from '@testing-library/react';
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
  it('is one thin row: the three tabs are gone (Community, Jobs and Services are in the bottom bar now)', async () => {
    const { container } = await show();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Community' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Jobs/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Services/ })).not.toBeInTheDocument();
    expect(container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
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

  it('is shown normally: the buttons can be reached', async () => {
    await show();
    expect(screen.getByRole('link', { name: 'Search' }).closest('[inert]')).toBeNull();
  });

  it('can fold away completely (while you scroll down): then Tab and screen readers skip every button', async () => {
    vi.mocked(meApi.counters).mockResolvedValue(NONE);
    loginAsMe();
    await renderApp(<HomeHeader hidden />);
    for (const name of ['Go to the home screen', 'Search', 'Notifications', 'Your profile']) {
      expect(screen.getByRole('link', { name, hidden: true }).closest('[inert]')).not.toBeNull();
    }
  });

  it('folds with no border or padding on the box that cuts it off, so no thin line is left behind', async () => {
    vi.mocked(meApi.counters).mockResolvedValue(NONE);
    loginAsMe();
    await renderApp(<HomeHeader hidden />);
    const cutter = screen.getByRole('link', { name: 'Search', hidden: true }).closest('header')?.parentElement;
    expect(cutter).toHaveClass('min-h-0', 'overflow-hidden');
    expect(cutter?.className).not.toMatch(/\b(border|p[xytblr]?-)/);
    expect(cutter?.parentElement).toHaveClass('grid-rows-[0fr]');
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

  async function openLayout(route = '/') {
    vi.mocked(meApi.counters).mockResolvedValue(NONE);
    loginAsMe();
    await renderApp(
      <Routes>
        <Route element={<HomeLayout />}>
          <Route path="/" element={<main data-testid="feed-list" />} />
          <Route path="/jobs" element={<main data-testid="jobs-list" />} />
        </Route>
      </Routes>,
      route,
    );
  }

  const header = () => screen.getByRole('link', { name: 'Search', hidden: true });

  it('folds the whole header away when the screen below is scrolled down, and brings it back when it is scrolled up', async () => {
    await openLayout();
    const list = screen.getByTestId('feed-list');
    expect(header().closest('[inert]')).toBeNull();

    scrollList(list, 300, 0);
    scrollList(list, 360, 16);
    expect(header().closest('[inert]')).not.toBeNull();

    scrollList(list, 330, 1000);
    expect(header().closest('[inert]')).toBeNull();
  });

  it('keeps the header while you are near the top of the screen', async () => {
    await openLayout();
    const list = screen.getByTestId('feed-list');
    scrollList(list, 10, 0);
    scrollList(list, 40, 16);
    expect(header().closest('[inert]')).toBeNull();
  });

  it('Jobs and Services use the same thin header, and the header starts shown on every new screen', async () => {
    await openLayout(paths.jobs);
    expect(header().closest('[inert]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to the home screen' })).toBeInTheDocument();
    // The mode switch (worker or company) is still there under the header on Jobs.
    expect(screen.getByRole('group', { name: 'Choose a mode' })).toBeInTheDocument();
  });

  it('the home feed has no mode switch under the header', async () => {
    await openLayout();
    expect(screen.queryByRole('group', { name: 'Choose a mode' })).not.toBeInTheDocument();
  });
});
