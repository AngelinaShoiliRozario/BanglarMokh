import type { Counters } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { meApi } from '@/lib/api/endpoints';
import { countersKey } from '@/lib/api/hooks/counters';
import { paths } from '@/lib/paths';
import { loginAsMe, renderApp } from '@/test-utils';
import { BottomNav } from './BottomNav';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, meApi: { ...actual.meApi, counters: vi.fn() } };
});

const NONE: Counters = { notifications: 0, chats: 0, friendRequests: 0, jobs: 0, services: 0 };

/** Draws the bar and waits until the numbers have arrived, so a test never looks too early. */
async function show(counters: Partial<Counters> = {}, route = '/') {
  vi.mocked(meApi.counters).mockResolvedValue({ ...NONE, ...counters });
  loginAsMe();
  const view = await renderApp(<BottomNav />, route);
  await waitFor(() => expect(view.client.getQueryState(countersKey)?.status).toBe('success'));
  return view;
}

beforeEach(() => {
  vi.mocked(meApi.counters).mockReset();
});

describe('Bottom bar', () => {
  it('has the five buttons of the design, in order: Home, Groups, Post, Chat, Friends', async () => {
    await show();
    const nav = screen.getByRole('navigation', { name: 'Main menu' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Home', 'Groups', 'Post', 'Chat', 'Friends']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([paths.home, paths.groups, paths.newPost(), paths.chats, paths.friends]);
  });

  it('the big green button starts a new post, and says so in words', async () => {
    await show();
    expect(screen.getByRole('link', { name: 'Add post' })).toHaveAttribute('href', paths.newPost());
  });

  it('marks the button of the page you are on, and only that one', async () => {
    await show({}, '/groups');
    expect(screen.getByRole('link', { name: 'Groups' })).toHaveAttribute('aria-current', 'page');
    for (const other of ['Home', 'Chat', 'Friends']) expect(screen.getByRole('link', { name: other })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Add post' })).not.toHaveAttribute('aria-current');
  });

  it('Home stays marked on Jobs, Services and the company portal, because they are tabs of the home screen', async () => {
    for (const route of [paths.home, paths.jobs, paths.services, paths.company]) {
      const view = await show({}, route);
      expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
      view.unmount();
    }
  });

  it('Home is not marked on other pages, but a page inside a button keeps that button marked', async () => {
    await show({}, paths.chat('chat-0000001'));
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('shows no number and no dot when nothing is new', async () => {
    const { container } = await show();
    expect(container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Chat' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Friends' })).toBeInTheDocument();
  });

  it('puts the number of unread chats on the Chat button, and says it in words for screen readers', async () => {
    await show({ chats: 3 });
    const chat = screen.getByRole('link', { name: 'Chat, 3 unread' });
    expect(chat).toHaveTextContent('3');
  });

  it('writes "9+" on the badge for ten or more, but the spoken label keeps the real number', async () => {
    await show({ chats: 12 });
    const chat = screen.getByRole('link', { name: 'Chat, 12 unread' });
    expect(chat).toHaveTextContent('9+');
    expect(chat).not.toHaveTextContent('12');
  });

  it('shows a small dot on Friends when there are new friend requests, and says it in words', async () => {
    const { container } = await show({ friendRequests: 2 });
    expect(screen.getByRole('link', { name: 'Friends, new requests' })).toHaveAttribute('href', paths.friends);
    // A dot has no number inside.
    const dots = container.querySelectorAll('span.bg-ptRed-500');
    expect(dots).toHaveLength(1);
    expect(dots[0]).toBeEmptyDOMElement();
  });

  it('a news dot never hides the real name of the button: the plain name is still part of the label', async () => {
    await show({ friendRequests: 1 });
    expect(screen.getByRole('link', { name: /^Friends/ })).toHaveAttribute('href', paths.friends);
  });

  it('Jobs and Services are not in the bar any more (they are tabs at the top of the home screen)', async () => {
    await show({ jobs: 3, services: 2 });
    expect(screen.queryByRole('link', { name: /^Jobs/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Services/ })).not.toBeInTheDocument();
  });
});
