import type { Counters } from '@banglarmokh/contracts';
import { screen } from '@testing-library/react';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '@/lib/session';
import { friendsApi, groupsApi, meApi, profileApi, publicApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { loginAsMe, renderApp } from '@/test-utils';
import { AppRoutes } from './routes';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    meApi: { ...actual.meApi, counters: vi.fn() },
    friendsApi: { ...actual.friendsApi, requests: vi.fn(), suggestions: vi.fn(), list: vi.fn() },
    groupsApi: { ...actual.groupsApi, list: vi.fn(), get: vi.fn(), posts: vi.fn() },
    profileApi: { ...actual.profileApi, cvDocument: vi.fn(), cvLinks: vi.fn() },
    publicApi: { cv: vi.fn(), trust: vi.fn(), reference: vi.fn(), answerReference: vi.fn() },
  };
});

const NONE: Counters = { notifications: 0, chats: 0, friendRequests: 0, jobs: 0, services: 0 };

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{`${pathname}${search}`}</output>;
}

async function open(route: string) {
  return renderApp(
    <>
      <AppRoutes />
      <Where />
    </>,
    route,
  );
}

const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  vi.mocked(meApi.counters).mockReset().mockResolvedValue(NONE);
  vi.mocked(friendsApi.requests).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(friendsApi.suggestions).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(friendsApi.list).mockReset().mockResolvedValue({ items: [], total: 0 });
  vi.mocked(groupsApi.list).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(groupsApi.get).mockReset().mockReturnValue(new Promise(() => {}));
  vi.mocked(groupsApi.posts).mockReset().mockReturnValue(new Promise(() => {}));
  vi.mocked(profileApi.cvDocument).mockReset().mockReturnValue(new Promise(() => {}));
  vi.mocked(profileApi.cvLinks).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(publicApi.cv).mockReset().mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
  vi.mocked(publicApi.trust).mockReset().mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
  vi.mocked(publicApi.reference).mockReset().mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
  loginAsMe();
});

describe('routes: the old Friends and Groups addresses', () => {
  it('/friends opens the Friends side of Community', async () => {
    await open('/friends');
    expect(await screen.findByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    expect(where()).toBe('/community?view=friends');
    expect(screen.getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('/groups opens the Groups side of Community', async () => {
    await open('/groups');
    expect(await screen.findByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    expect(where()).toBe('/community?view=groups');
    expect(screen.getByRole('button', { name: 'Groups' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the small tab of an old Friends link (for example from a notification)', async () => {
    await open('/friends?tab=suggestions');
    expect(await screen.findByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    expect(where()).toBe('/community?tab=suggestions&view=friends');
    expect(screen.getByRole('button', { name: 'Suggestions' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('the old address decides the side: a "view" in it cannot change that', async () => {
    await open('/friends?view=groups');
    expect(await screen.findByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    expect(where()).toBe('/community?view=friends');
  });

  it('only ever lands on Community, so a link cannot send a person somewhere else', async () => {
    await open('/groups?next=https://evil.example/&redirect=//evil.example');
    expect(await screen.findByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    expect(screen.getByTestId('where').textContent?.startsWith('/community?')).toBe(true);
  });

  it('a single group page still opens at /groups/:id and is not sent to Community', async () => {
    await open('/groups/group-0001');
    expect(where()).toBe('/groups/group-0001');
    expect(screen.queryByRole('heading', { level: 1, name: 'Community' })).not.toBeInTheDocument();
  });

  it('opens the safety page at /safety (the "Learn more" link on Home leads there), without a bottom bar', async () => {
    await open('/safety');
    expect(await screen.findByRole('heading', { level: 1, name: 'Stay safe from scams' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  });

  it('/community is the one place for both, with the one bottom bar under it', async () => {
    await open('/community');
    expect(await screen.findByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page');
  });
});

const A_LONG_SECRET = 'q'.repeat(32);

describe('routes: the CV page and the pages that open without login', () => {
  it('/cv is the CV page, without a bottom bar (like the profile it comes from)', async () => {
    await open('/cv');
    expect(await screen.findByRole('heading', { level: 1, name: 'My CV' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  });

  it('/cv needs a login: a person who is not logged in is sent away and sees no CV', async () => {
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    await open('/cv');
    await screen.findByTestId('where');
    expect(where()).not.toBe('/cv');
    expect(profileApi.cvDocument).not.toHaveBeenCalled();
  });

  it('/c/:token opens for a person who is NOT logged in (an employer), and stays on its own address', async () => {
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    await open(`/c/${A_LONG_SECRET}`);
    expect(await screen.findByRole('heading', { name: 'This link does not work any more' })).toBeInTheDocument();
    expect(where()).toBe(`/c/${A_LONG_SECRET}`);
    expect(publicApi.cv).toHaveBeenCalledWith(A_LONG_SECRET);
  });

  it('/v/:code opens for a person who is NOT logged in, and stays on its own address', async () => {
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    await open(`/v/${A_LONG_SECRET}`);
    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeInTheDocument();
    expect(where()).toBe(`/v/${A_LONG_SECRET}`);
    expect(publicApi.trust).toHaveBeenCalledWith(A_LONG_SECRET);
  });

  it('/r/:token opens for a person who is NOT logged in (a former boss asked for a reference), and stays on its own address', async () => {
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    await open(`/r/${A_LONG_SECRET}`);
    expect(await screen.findByRole('heading', { name: 'This link does not work any more' })).toBeInTheDocument();
    expect(where()).toBe(`/r/${A_LONG_SECRET}`);
    expect(publicApi.reference).toHaveBeenCalledWith(A_LONG_SECRET);
  });

  it('/staff opens for a person who is NOT logged in as a user (the team has its own login), and stays on its own address', async () => {
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    await open('/staff');
    expect(await screen.findByRole('heading', { level: 1, name: 'Team screen' })).toBeInTheDocument();
    expect(where()).toBe('/staff');
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  });

  it('the public pages have no bottom bar and no way into the app\'s private screens', async () => {
    await open(`/c/${A_LONG_SECRET}`);
    await screen.findByRole('heading', { name: 'This link does not work any more' });
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  });
});
