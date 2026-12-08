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
  it('has the five buttons, in order: Home, Community, Chat, Jobs, Services', async () => {
    await show();
    const nav = screen.getByRole('navigation', { name: 'Main menu' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Home', 'Community', 'Chat', 'Jobs', 'Services']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([paths.home, paths.community, paths.chats, paths.jobs, paths.services]);
  });

  it('every button keeps its words (a screen reader needs them, and so does a person who does not know the icon)', async () => {
    await show();
    for (const name of ['Home', 'Community', 'Chat', 'Jobs', 'Services']) expect(screen.getByRole('link', { name })).toHaveTextContent(name);
  });

  it('has no big green Post button any more: the post box on Home starts a post', async () => {
    await show();
    expect(screen.queryByRole('link', { name: /post/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Groups' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Friends' })).not.toBeInTheDocument();
  });

  it('marks the button of the page you are on, and only that one', async () => {
    await show({}, paths.community);
    expect(screen.getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page');
    for (const other of ['Home', 'Chat', 'Jobs', 'Services']) expect(screen.getByRole('link', { name: other })).not.toHaveAttribute('aria-current');
  });

  it('Home is marked on the feed only, because every address starts with "/"', async () => {
    await show({}, paths.home);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    for (const other of ['Community', 'Chat', 'Jobs', 'Services']) expect(screen.getByRole('link', { name: other })).not.toHaveAttribute('aria-current');
  });

  it('Jobs and Services each get their own mark now, and Home is not marked there', async () => {
    for (const [route, name] of [
      [paths.jobs, 'Jobs'],
      [paths.services, 'Services'],
    ] as const) {
      const view = await show({}, route);
      expect(screen.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
      view.unmount();
    }
  });

  it('a page inside a button keeps that button marked (a chat, or the Groups side of Community)', async () => {
    const chat = await show({}, paths.chat('chat-0000001'));
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    chat.unmount();

    await show({}, paths.groups);
    expect(screen.getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows no number and no dot when nothing is new', async () => {
    const { container } = await show();
    expect(container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
    for (const name of ['Community', 'Chat', 'Jobs', 'Services']) expect(screen.getByRole('link', { name })).toBeInTheDocument();
  });

  it('shows no number and no dot before the server has answered (nothing is guessed on the phone)', async () => {
    vi.mocked(meApi.counters).mockReturnValue(new Promise(() => {}));
    loginAsMe();
    const { container } = await renderApp(<BottomNav />);
    expect(container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Jobs' })).toBeInTheDocument();
  });

  it('shows no number and no dot when the server cannot be reached', async () => {
    vi.mocked(meApi.counters).mockRejectedValue(new Error('offline'));
    loginAsMe();
    const view = await renderApp(<BottomNav />);
    await waitFor(() => expect(view.client.getQueryState(countersKey)?.status).toBe('error'));
    expect(view.container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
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

  it('shows a small dot on Community when there are new friend requests, and says it in words', async () => {
    const { container } = await show({ friendRequests: 2 });
    expect(screen.getByRole('link', { name: 'Community, new friend requests' })).toHaveAttribute('href', paths.community);
    // A dot has no number inside.
    const dots = container.querySelectorAll('span.bg-ptRed-500');
    expect(dots).toHaveLength(1);
    expect(dots[0]).toBeEmptyDOMElement();
  });

  it('shows a small dot on Jobs and on Services when something is new there, and says it in words', async () => {
    const { container } = await show({ jobs: 2, services: 1 });
    expect(screen.getByRole('link', { name: 'Jobs, something new' })).toHaveAttribute('href', paths.jobs);
    expect(screen.getByRole('link', { name: 'Services, something new' })).toHaveAttribute('href', paths.services);
    const dots = container.querySelectorAll('nav span.bg-ptRed-500');
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(dot).toBeEmptyDOMElement();
  });

  it('each dot sits on its own button only', async () => {
    await show({ jobs: 1 });
    for (const name of ['Home', 'Community', 'Chat', 'Services']) {
      const link = screen.getByRole('link', { name });
      expect(link.querySelector('.bg-ptRed-500')).toBeNull();
    }
    expect(screen.getByRole('link', { name: 'Jobs, something new' }).querySelector('.bg-ptRed-500')).not.toBeNull();
  });

  it('a news dot never hides the real name of the button: the plain name is still part of the label', async () => {
    await show({ friendRequests: 1, jobs: 1, services: 1 });
    expect(screen.getByRole('link', { name: /^Community/ })).toHaveAttribute('href', paths.community);
    expect(screen.getByRole('link', { name: /^Jobs/ })).toHaveAttribute('href', paths.jobs);
    expect(screen.getByRole('link', { name: /^Services/ })).toHaveAttribute('href', paths.services);
  });

  it('the old Friends and Groups addresses are not in the bar any more (they open inside Community)', async () => {
    await show({ friendRequests: 1 });
    const hrefs = within(screen.getByRole('navigation', { name: 'Main menu' }))
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(hrefs).not.toContain('/friends');
    expect(hrefs).not.toContain('/groups');
  });
});
