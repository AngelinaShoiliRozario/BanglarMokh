import type { FriendRequest, Group } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { friendsApi, groupsApi } from '@/lib/api/endpoints';
import { loginAsMe, renderApp } from '@/test-utils';
import { Community } from './Community';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    friendsApi: { ...actual.friendsApi, requests: vi.fn(), suggestions: vi.fn(), list: vi.fn() },
    groupsApi: { ...actual.groupsApi, list: vi.fn() },
  };
});

const request = (n: number): FriendRequest => ({
  id: `request-000${n}`,
  user: { id: `person-000${n}`, name: `Person ${n}`, avatarUrl: null, city: 'Lisbon' },
  district: 'Sylhet',
  mutualCount: 0,
  createdAt: `2026-01-0${n}T10:00:00.000Z`,
});

const LISBON: Group = { id: 'group-0001', slug: 'lisbon', name: 'Lisbon', kind: 'city', about: 'Life in Lisbon', mark: 'L', tone: 5, memberCount: 120, joined: false };

/** Shows the address, so a test can say where the page is. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{`${pathname}${search}`}</output>;
}

async function open(route = '/community') {
  return renderApp(
    <>
      <Routes>
        <Route path="/community" element={<Community />} />
      </Routes>
      <Where />
    </>,
    route,
  );
}

const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  for (const fn of [friendsApi.requests, friendsApi.suggestions, friendsApi.list, groupsApi.list]) vi.mocked(fn).mockReset();
  vi.mocked(friendsApi.requests).mockResolvedValue({ items: [] });
  vi.mocked(friendsApi.suggestions).mockResolvedValue({ items: [] });
  vi.mocked(friendsApi.list).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(groupsApi.list).mockResolvedValue({ items: [LISBON] });
  loginAsMe();
});

describe('Community screen', () => {
  it('has the title Community and a Friends | Groups switch, with Friends open', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Community' })).toBeInTheDocument();
    const switcher = screen.getByRole('group', { name: 'Friends or Groups' });
    const [friends, groups] = within(switcher).getAllByRole('button');
    expect(friends).toHaveTextContent('Friends');
    expect(groups).toHaveTextContent('Groups');
    expect(friends).toHaveAttribute('aria-pressed', 'true');
    expect(groups).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('group', { name: 'Friends sections' })).toBeInTheDocument();
    expect(await screen.findByText('No new friend requests.')).toBeInTheDocument();
  });

  it('opens the Groups side when the address says so', async () => {
    await open('/community?view=groups');
    expect(within(screen.getByRole('group', { name: 'Friends or Groups' })).getByRole('button', { name: 'Groups' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Bangladeshis in Lisbon')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search groups' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Friends sections' })).not.toBeInTheDocument();
  });

  it('opens Friends for any other value in the address, so a strange link never breaks the page', async () => {
    for (const view of ['friends', 'nonsense', '', '<script>']) {
      const screenView = await open(`/community?view=${encodeURIComponent(view)}`);
      expect(screen.getByRole('group', { name: 'Friends sections' })).toBeInTheDocument();
      screenView.unmount();
    }
  });

  it('switches side when you tap Groups or Friends, and the address follows (without adding a step to "Back")', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Groups' }));
    expect(where()).toBe('/community?view=groups');
    expect(await screen.findByText('Bangladeshis in Lisbon')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Friends' }));
    expect(where()).toBe('/community?view=friends');
    expect(screen.getByRole('group', { name: 'Friends sections' })).toBeInTheDocument();
  });

  it('the small tabs of Friends keep the side in the address, and changing side starts the new side clean', async () => {
    const user = userEvent.setup();
    await open('/community?view=friends');
    await user.click(screen.getByRole('button', { name: 'Suggestions' }));
    expect(where()).toBe('/community?view=friends&tab=suggestions');
    await user.click(screen.getByRole('button', { name: 'Your friends' }));
    expect(where()).toBe('/community?view=friends&tab=all');
    await user.click(screen.getByRole('button', { name: 'Requests' }));
    expect(where()).toBe('/community?view=friends');

    await user.click(screen.getByRole('button', { name: 'Your friends' }));
    await user.click(screen.getByRole('button', { name: 'Groups' }));
    expect(where()).toBe('/community?view=groups');
  });

  it('opens the small tab named in the address', async () => {
    await open('/community?view=friends&tab=all');
    expect(screen.getByRole('button', { name: 'Your friends' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(friendsApi.list).toHaveBeenCalled());
  });

  it('has the "Find people" search button on the Friends side only', async () => {
    const user = userEvent.setup();
    await open();
    // It opens the new search with the People tab chosen.
    expect(screen.getByRole('link', { name: 'Find people' })).toHaveAttribute('href', '/search?tab=people');
    await user.click(screen.getByRole('button', { name: 'Groups' }));
    expect(screen.queryByRole('link', { name: 'Find people' })).not.toBeInTheDocument();
  });

  it('puts the number of new friend requests on the Friends button, and says it in words', async () => {
    vi.mocked(friendsApi.requests).mockResolvedValue({ items: [request(1), request(2)] });
    await open();
    const friends = await screen.findByRole('button', { name: 'Friends, 2 new requests' });
    expect(friends).toHaveTextContent('2');
  });

  it('says "1 new request" for one, and shows no number for none', async () => {
    vi.mocked(friendsApi.requests).mockResolvedValue({ items: [request(1)] });
    const one = await open();
    expect(await screen.findByRole('button', { name: 'Friends, 1 new request' })).toBeInTheDocument();
    one.unmount();

    vi.mocked(friendsApi.requests).mockResolvedValue({ items: [] });
    await open();
    await screen.findByText('No new friend requests.');
    const friends = screen.getByRole('button', { name: 'Friends' });
    expect(friends).not.toHaveTextContent(/\d/);
  });

  it('writes "9+" on the Friends button for ten or more requests, and the spoken label keeps the real number', async () => {
    vi.mocked(friendsApi.requests).mockResolvedValue({ items: Array.from({ length: 12 }, (_, i) => ({ ...request(1), id: `request-${i}`, user: { ...request(1).user, id: `person-${i}`, name: `Person ${i}` } })) });
    await open();
    const friends = await screen.findByRole('button', { name: 'Friends, 12 new requests' });
    expect(friends).toHaveTextContent('9+');
    expect(friends).not.toHaveTextContent('12');
  });

  it('the Groups button never carries a number', async () => {
    vi.mocked(friendsApi.requests).mockResolvedValue({ items: [request(1)] });
    await open();
    await screen.findByRole('button', { name: 'Friends, 1 new request' });
    expect(screen.getByRole('button', { name: 'Groups' })).not.toHaveTextContent(/\d/);
  });
});
