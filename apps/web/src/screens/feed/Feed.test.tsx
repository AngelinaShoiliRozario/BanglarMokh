import type { Post } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { friendsApi, groupsApi, meApi, postsApi, storiesApi } from '@/lib/api/endpoints';
import { paths } from '@/lib/paths';
import { loginAsMe, renderApp } from '@/test-utils';
import { Feed } from './Feed';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    meApi: { ...actual.meApi, counters: vi.fn() },
    postsApi: { ...actual.postsApi, feed: vi.fn() },
    storiesApi: { ...actual.storiesApi, rail: vi.fn() },
    groupsApi: { ...actual.groupsApi, list: vi.fn() },
    friendsApi: { ...actual.friendsApi, suggestions: vi.fn() },
  };
});

function post(n: number, over: Partial<Post> = {}): Post {
  return {
    id: `post-000000${n}`,
    kind: 'post',
    text: `Post number ${n}`,
    topic: null,
    tags: [],
    audience: 'public',
    group: null,
    city: 'Lisbon',
    author: { id: 'person-0009', name: 'Sumaiya Akter', avatarUrl: null, city: 'Lisbon' },
    media: [],
    likeCount: 0,
    replyCount: 0,
    shareCount: 0,
    viewCount: 0,
    solved: false,
    solution: null,
    viewer: { liked: false, saved: false, following: false },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

async function open(posts: Post[] = [post(1), post(2)]) {
  vi.mocked(postsApi.feed).mockResolvedValue({ items: posts, nextCursor: null });
  const view = await renderApp(<Feed />);
  await waitFor(() => expect(view.client.getQueryState(['feed', {}])?.status).toBe('success'));
  return view;
}

/** True when `a` comes before `b` in the page. */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  vi.mocked(meApi.counters).mockReset().mockResolvedValue({ notifications: 0, chats: 0, friendRequests: 0, jobs: 0, services: 0 });
  vi.mocked(postsApi.feed).mockReset();
  vi.mocked(storiesApi.rail).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(groupsApi.list).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(friendsApi.suggestions).mockReset().mockResolvedValue({ items: [] });
  loginAsMe();
});

describe('Home feed', () => {
  it('puts the post box first, then the story cards, then the safety line, then the posts', async () => {
    await open();
    const postBox = screen.getByRole('region', { name: 'Create a post' });
    const stories = screen.getByRole('region', { name: 'Stories' });
    const safety = screen.getByRole('complementary', { name: 'Safety notice' });
    const firstPost = await screen.findByText('Post number 1');
    expect(before(postBox, stories)).toBe(true);
    expect(before(stories, safety)).toBe(true);
    expect(before(safety, firstPost)).toBe(true);
  });

  it('has no filter chips any more: the feed is one plain list', async () => {
    await open();
    expect(screen.queryByRole('group', { name: 'Filter the feed' })).not.toBeInTheDocument();
    for (const name of ['All Feed', 'NIF & AIMA Help', 'Room / Seat', 'Videos']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    // The feed asks the server for everything, with no topic and no media filter.
    const asked = vi.mocked(postsApi.feed).mock.calls[0]?.[0];
    expect(asked).toBeDefined();
    expect(asked).not.toHaveProperty('topic');
    expect(asked).not.toHaveProperty('media');
  });

  it('keeps the post box with its three quick buttons', async () => {
    await open();
    const postBox = screen.getByRole('region', { name: 'Create a post' });
    expect(within(postBox).getByRole('link', { name: 'Photo / Video' })).toHaveAttribute('href', paths.newPost());
    expect(within(postBox).getByRole('link', { name: 'NIF / Help' })).toHaveAttribute('href', paths.newPost({ kind: 'help', topic: 'papers' }));
    expect(within(postBox).getByRole('link', { name: 'Room Share' })).toHaveAttribute('href', paths.newPost({ topic: 'housing' }));
  });

  it('shows the scam warning as one short line, with a "Learn more" link to the safety page', async () => {
    await open();
    const notice = screen.getByRole('complementary', { name: 'Safety notice' });
    expect(notice).toHaveTextContent('Offers in posts are not checked. Never pay for a job or a visa.');
    const more = within(notice).getByRole('link', { name: 'Learn more about staying safe from scams' });
    expect(more).toHaveAttribute('href', paths.safety);
    expect(more).toHaveTextContent('Learn more');
    // The big card with its two buttons is gone: Jobs and Services are in the bottom bar now.
    expect(within(notice).queryByRole('link', { name: /Open Jobs|Open Services/ })).not.toBeInTheDocument();
  });

  it('keeps the scam warning on screen when the feed is empty or cannot be loaded', async () => {
    await open([]);
    expect(await screen.findByText('Your feed is empty. Join a group or add friends to see posts here.')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Safety notice' })).toBeInTheDocument();
  });

  it('keeps the scam warning on screen when the feed fails', async () => {
    vi.mocked(postsApi.feed).mockRejectedValue(new Error('offline'));
    const view = await renderApp(<Feed />);
    await waitFor(() => expect(view.client.getQueryState(['feed', {}])?.status).toBe('error'));
    expect(screen.getByRole('complementary', { name: 'Safety notice' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Learn more about staying safe from scams' })).toBeInTheDocument();
  });

  it('shows the posts under the safety line, the first one before the groups and people strip', async () => {
    await open([post(1), post(2), post(3)]);
    const first = await screen.findByText('Post number 1');
    const strip = screen.getByRole('region', { name: 'Groups & Friends' });
    const second = screen.getByText('Post number 2');
    expect(before(first, strip)).toBe(true);
    expect(before(strip, second)).toBe(true);
  });

  it('has a page title for screen readers', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
  });
});
