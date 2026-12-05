import type { Counters } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { meApi } from '@/lib/api/endpoints';
import { countersKey } from '@/lib/api/hooks/counters';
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
  it('has the five tabs of the design, in order: Home, Jobs, Services, Chat, CV/Profile', async () => {
    await show();
    const nav = screen.getByRole('navigation', { name: 'Main menu' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Home', 'Jobs', 'Services', 'Chat', 'CV/Profile']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/', '/jobs', '/services', '/chats', '/profile']);
  });

  it('marks the tab of the page you are on, and only that one', async () => {
    await show({}, '/jobs');
    expect(screen.getByRole('link', { name: 'Jobs' })).toHaveAttribute('aria-current', 'page');
    for (const other of ['Home', 'Services', 'Chat', 'CV/Profile']) expect(screen.getByRole('link', { name: other })).not.toHaveAttribute('aria-current');
  });

  it('Home is not marked on other pages, but a page inside a tab keeps its tab marked', async () => {
    await show({}, '/chats/chat-0000001');
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('shows no number and no dot when nothing is new', async () => {
    const { container } = await show();
    expect(container.querySelectorAll('.bg-ptRed-500')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Chat' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jobs' })).toBeInTheDocument();
  });

  it('puts the number of unread chats on the Chat tab, and says it in words for screen readers', async () => {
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

  it('shows a small dot on Jobs and on Services when something is new there', async () => {
    const { container } = await show({ jobs: 2, services: 1 });
    expect(screen.getByRole('link', { name: 'Jobs, something new' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Services, something new' })).toBeInTheDocument();
    // A dot has no number inside.
    expect(container.querySelectorAll('span.bg-ptRed-500')).toHaveLength(2);
  });

  it('a news dot never hides the real name of the tab: the plain name is still part of the label', async () => {
    await show({ jobs: 1 });
    expect(screen.getByRole('link', { name: /^Jobs/ })).toHaveAttribute('href', '/jobs');
  });
});
