import type { Group, Job, Post, SearchPostsResult, Service, TagPage, UserBrief } from '@banglarmokh/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchApi, tagsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { paths } from '@/lib/paths';
import { recentSearches, rememberSearch } from '@/lib/recent-searches';
import { loginAsMe, renderApp } from '@/test-utils';
import { Search } from './Search';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    tagsApi: { suggest: vi.fn(), trending: vi.fn(), lookup: vi.fn() },
    searchApi: { top: vi.fn(), posts: vi.fn(), people: vi.fn(), groups: vi.fn(), jobs: vi.fn(), services: vi.fn() },
  };
});

/* ---------- small fixtures ---------- */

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

const person = (over: Partial<UserBrief> = {}): UserBrief => ({ id: 'person-0002', name: 'Rahim Uddin', avatarUrl: null, city: 'Lisbon', ...over });

const group = (over: Partial<Group> = {}): Group => ({
  id: 'group-0001',
  slug: 'lisbon',
  name: 'Lisbon',
  kind: 'city',
  about: 'Life in Lisbon',
  mark: 'L',
  tone: 5,
  memberCount: 120,
  joined: false,
  ...over,
});

const job = (over: Partial<Job> = {}): Job => ({
  id: 'job-0000001',
  company: { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: false },
  title: 'Berry picker',
  city: 'Alentejo',
  location: 'Near Odemira',
  category: 'agriculture',
  salary: '€1,000 / month',
  accommodation: 'shared',
  perks: [],
  language: 'Basic Portuguese helps',
  status: 'active',
  questionCount: 0,
  applicantCount: null,
  viewer: { isOwner: false, applied: false, applicationStatus: null },
  createdAt: new Date().toISOString(),
  ...over,
});

const service = (over: Partial<Service> = {}): Service => ({
  id: 'service-0001',
  owner: { id: 'person-0003', name: 'Imran Hossain', avatarUrl: null, city: 'Lisbon' },
  title: 'Moving help with a van',
  category: 'shifting',
  rate: '€30 / hour',
  area: 'Lisbon and Amadora',
  bio: 'Van and two people.',
  status: 'active',
  rating: null,
  ratingCount: 0,
  completedCount: 0,
  viewer: { isOwner: false },
  createdAt: new Date().toISOString(),
  ...over,
});

const TAG: NonNullable<TagPage['tag']> = { id: 'tag-0000001', name: 'room', label: 'Room', hidden: false, posts: 2 };

const postsResult = (items: Post[], over: Partial<SearchPostsResult> = {}): SearchPostsResult => ({ items, nextCursor: null, total: items.length, tag: null, ...over });
const top = (over: Partial<Awaited<ReturnType<typeof searchApi.top>>> = {}) => ({ tag: null, posts: [], people: [], groups: [], jobs: [], services: [], ...over });

/* ---------- the page ---------- */

/** Shows the address, so a test can say where the page is. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{`${pathname}${search}`}</output>;
}

async function open(route = '/search') {
  return renderApp(
    <>
      <Routes>
        <Route path="/search" element={<Search />} />
        <Route path="*" element={<p>Another page</p>} />
      </Routes>
      <Where />
    </>,
    route,
  );
}

const where = () => screen.getByTestId('where').textContent;
const box = () => screen.getByRole('searchbox', { name: 'Search' });
const tabs = () => screen.getByRole('group', { name: 'Kind of result' });
const tab = (name: string) => within(tabs()).getByRole('button', { name });
/** The words after "?" in the address, as an object. */
const query = () => Object.fromEntries(new URLSearchParams((where() ?? '').split('?')[1] ?? ''));
/** The filters the server was last asked for on one tab. */
const lastCall = (fn: unknown) => {
  const calls = vi.mocked(fn as (...args: unknown[]) => unknown).mock.calls;
  return calls[calls.length - 1];
};
/** Waits a little longer than the 300 ms the page waits after the last key. */
const afterTyping = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 420)));

beforeEach(() => {
  localStorage.clear();
  for (const fn of [...Object.values(vi.mocked(searchApi)), ...Object.values(vi.mocked(tagsApi))]) vi.mocked(fn).mockReset();
  vi.mocked(tagsApi.trending).mockResolvedValue({ items: [] });
  vi.mocked(tagsApi.suggest).mockResolvedValue({ items: [] });
  vi.mocked(searchApi.top).mockResolvedValue(top());
  vi.mocked(searchApi.posts).mockResolvedValue(postsResult([]));
  vi.mocked(searchApi.people).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(searchApi.groups).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(searchApi.jobs).mockResolvedValue({ items: [], nextCursor: null, total: 0 });
  vi.mocked(searchApi.services).mockResolvedValue({ items: [], nextCursor: null, total: 0 });
  loginAsMe();
});

/* ============================================================================================ */

describe('Search: before anything is typed', () => {
  it('shows the search box (with focus), the hint, and no tabs and no filters yet', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Search' })).toBeInTheDocument();
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute('maxlength', '60');
    expect(screen.getByText('Type at least 2 letters. Start with # to find a tag, like #room.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Kind of result' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Filters/ })).not.toBeInTheDocument();
    expect(searchApi.top).not.toHaveBeenCalled();
  });

  it('shows trending tags, and tags to try without the ones that already trend', async () => {
    vi.mocked(tagsApi.trending).mockResolvedValue({ items: [{ name: 'room', label: 'Room', people: 12, posts: 30 }, { name: 'nif', label: 'NIF', people: 1, posts: 1 }] });
    vi.mocked(tagsApi.suggest).mockResolvedValue({
      items: [
        { name: 'room', label: 'Room', posts: 30 },
        { name: 'aima', label: 'AIMA', posts: 5 },
        { name: 'job', label: 'job', posts: 4 },
      ],
    });
    await open();

    const trending = await screen.findByRole('region', { name: /Trending now/ });
    const room = within(trending).getByRole('link', { name: /#Room/ });
    expect(room).toHaveAttribute('href', paths.tag('room'));
    expect(room).toHaveTextContent('12 people');
    expect(within(trending).getByRole('link', { name: /#NIF/ })).toHaveTextContent('1 person');
    expect(screen.getByText('Tags that different people used in the last 30 days.')).toBeInTheDocument();

    const tryTags = await screen.findByRole('region', { name: 'Tags to try' });
    expect(within(tryTags).getAllByRole('link').map((a) => a.textContent)).toEqual(['#AIMA', '#job']);
  });

  it('still opens when the tags cannot be loaded', async () => {
    vi.mocked(tagsApi.trending).mockRejectedValue(new ApiError(500, 'internal', 'Something went wrong.'));
    vi.mocked(tagsApi.suggest).mockRejectedValue(new ApiError(500, 'internal', 'Something went wrong.'));
    await open();
    expect(await screen.findByText('Type at least 2 letters. Start with # to find a tag, like #room.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Trending now/ })).not.toBeInTheDocument();
    expect(box()).toBeEnabled();
  });

  it('opens a tag page from a tag link, with no typing, and puts it in the box and in the recent searches', async () => {
    const user = userEvent.setup();
    vi.mocked(tagsApi.trending).mockResolvedValue({ items: [{ name: 'room', label: 'Room', people: 3, posts: 4 }] });
    vi.mocked(searchApi.posts).mockResolvedValue(postsResult([post(1), post(2)], { tag: TAG }));
    await open();

    await user.click(await screen.findByRole('link', { name: /#Room/ }));

    expect(where()).toBe('/search?q=%23room');
    expect(await screen.findByRole('heading', { level: 2, name: '#Room' })).toBeInTheDocument();
    expect(box()).toHaveValue('#room');
    expect(recentSearches()).toEqual(['#room']);
  });

  it('lists the recent searches (newest first), and a tap on one searches again', async () => {
    const user = userEvent.setup();
    rememberSearch('papers');
    rememberSearch('room in Porto');
    await open();

    const recent = screen.getByRole('region', { name: 'Recent searches' });
    expect(within(recent).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['room in Porto', 'papers']);
    expect(screen.getByText('Recent searches stay only on this phone.')).toBeInTheDocument();

    await user.click(within(recent).getByRole('button', { name: 'papers' }));

    expect(where()).toBe('/search?q=papers');
    expect(box()).toHaveValue('papers');
    await afterTyping();
    expect(where()).toBe('/search?q=papers');
    await waitFor(() => expect(searchApi.top).toHaveBeenCalledWith('papers', expect.anything()));
    expect(recentSearches()[0]).toBe('papers');
  });

  it('removes one recent search with its x, and all of them with "Clear all"', async () => {
    const user = userEvent.setup();
    rememberSearch('papers');
    rememberSearch('room');
    await open();

    await user.click(screen.getByRole('button', { name: 'Remove room from recent searches' }));
    expect(screen.queryByRole('button', { name: 'room' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'papers' })).toBeInTheDocument();
    expect(recentSearches()).toEqual(['papers']);

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByRole('region', { name: 'Recent searches' })).not.toBeInTheDocument();
    expect(recentSearches()).toEqual([]);
    expect(localStorage.getItem('bm_recent_searches')).toBeNull();
  });
});

/* ============================================================================================ */

describe('Search: typing', () => {
  it('asks nothing for one letter, and the page keeps showing the home view', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(box(), 'r');
    await afterTyping();
    expect(searchApi.top).not.toHaveBeenCalled();
    expect(searchApi.posts).not.toHaveBeenCalled();
    expect(screen.getByText('Type at least 2 letters. Start with # to find a tag, like #room.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Kind of result' })).not.toBeInTheDocument();
  });

  it('asks nothing for "#" and one letter either', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(box(), '#r');
    await afterTyping();
    expect(searchApi.posts).not.toHaveBeenCalled();
    expect(searchApi.top).not.toHaveBeenCalled();
  });

  it('waits for the end of the word: one question to the server, and the address follows without a new step in Back', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(box(), 'room');
    await waitFor(() => expect(query()).toEqual({ q: 'room' }));
    await waitFor(() => expect(searchApi.top).toHaveBeenCalledTimes(1));
    expect(searchApi.top).toHaveBeenCalledWith('room', expect.anything());
    // The tabs appear with "Top" chosen.
    expect(tab('Top')).toHaveAttribute('aria-pressed', 'true');
    expect(tab('Posts')).toHaveAttribute('aria-pressed', 'false');
  });

  it('searches at once on Enter, and remembers the search on this phone', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(box(), 'papers{Enter}');
    expect(where()).toBe('/search?q=papers');
    expect(recentSearches()).toEqual(['papers']);
    await waitFor(() => expect(searchApi.top).toHaveBeenCalledWith('papers', expect.anything()));
    // Regression: the short wait after the last key must not write an older text over the one that Enter just chose.
    await afterTyping();
    expect(where()).toBe('/search?q=papers');
    expect(searchApi.top).toHaveBeenCalledTimes(1);
  });

  it('does not remember a short text that was sent with Enter', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(box(), 'a{Enter}');
    expect(recentSearches()).toEqual([]);
    expect(searchApi.top).not.toHaveBeenCalled();
  });

  it('goes back to the home view as soon as the box is cleared', async () => {
    const user = userEvent.setup();
    rememberSearch('nif');
    await open('/search?q=room');
    expect(await screen.findByRole('group', { name: 'Kind of result' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear' }));

    expect(box()).toHaveValue('');
    expect(where()).toBe('/search');
    expect(screen.queryByRole('group', { name: 'Kind of result' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recent searches' })).toBeInTheDocument();
    // Regression: the old text must not come back into the address a moment later.
    await afterTyping();
    expect(where()).toBe('/search');
    expect(box()).toHaveValue('');
  });

  it('opens with the text of the address in the box, and does not search again for it (no new step, no loop)', async () => {
    await open('/search?q=room');
    expect(box()).toHaveValue('room');
    expect(box()).not.toHaveFocus();
    await afterTyping();
    expect(where()).toBe('/search?q=room');
    expect(searchApi.top).toHaveBeenCalledTimes(1);
  });

  it('cleans a messy address: line breaks, extra spaces and a very long text', async () => {
    const long = 'a'.repeat(100);
    await open(`/search?q=${encodeURIComponent(`  room\n\n in    Porto  `)}`);
    expect(box()).toHaveValue('room in Porto');
    expect(await screen.findByRole('group', { name: 'Kind of result' })).toBeInTheDocument();
    expect(searchApi.top).toHaveBeenCalledWith('room in Porto', expect.anything());

    // 60 letters at most, as the server accepts.
    const second = await open(`/search?q=${long}`);
    expect(second.getAllByRole('searchbox', { name: 'Search' }).at(-1)).toHaveValue('a'.repeat(60));
  });

  it('shows what was typed in the address as plain text, never as markup', async () => {
    await open(`/search?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}&tab=people`);
    expect(await screen.findByText(/Nothing found for “<img src=x onerror=alert\(1\)>”\./)).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    expect(box()).toHaveValue('<img src=x onerror=alert(1)>');
  });
});

/* ============================================================================================ */

describe('Search: the Top tab', () => {
  it('shows a few of each kind, each with a heading and a "See all" button', async () => {
    vi.mocked(searchApi.top).mockResolvedValue(
      top({ posts: [post(1)], people: [person()], groups: [group()], jobs: [job()], services: [service()] }),
    );
    await open('/search?q=room');

    for (const name of ['People', 'Groups', 'Posts', 'Jobs', 'Services']) {
      expect(await screen.findByRole('heading', { level: 2, name })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: `See all results: ${name}` })).toHaveTextContent('See all');
    }
    expect(screen.getByText('Post number 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Rahim Uddin/ })).toHaveAttribute('href', '/u/person-0002');
    expect(screen.getByRole('link', { name: /Bangladeshis in Lisbon/ })).toHaveAttribute('href', paths.group('group-0001'));
    expect(screen.getByText('Berry picker')).toBeInTheDocument();
    expect(screen.getByText('Moving help with a van')).toBeInTheDocument();
  });

  it('leaves out a kind that has no result', async () => {
    vi.mocked(searchApi.top).mockResolvedValue(top({ people: [person()] }));
    await open('/search?q=rahim');
    expect(await screen.findByRole('heading', { level: 2, name: 'People' })).toBeInTheDocument();
    for (const name of ['Groups', 'Posts', 'Jobs', 'Services']) expect(screen.queryByRole('heading', { level: 2, name })).not.toBeInTheDocument();
  });

  it('"See all" opens that tab and the address keeps it', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.top).mockResolvedValue(top({ jobs: [job()] }));
    vi.mocked(searchApi.jobs).mockResolvedValue({ items: [job(), job({ id: 'job-0000002', title: 'Kitchen helper' })], nextCursor: null, total: 2 });
    await open('/search?q=room');

    await user.click(await screen.findByRole('button', { name: 'See all results: Jobs' }));

    expect(query()).toEqual({ q: 'room', tab: 'jobs' });
    expect(tab('Jobs')).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('2 jobs')).toBeInTheDocument();
    expect(screen.getByText('Kitchen helper')).toBeInTheDocument();
  });

  it('says so when nothing is found, and offers to ask the community (with a tag, so helpers can find the question)', async () => {
    await open('/search?q=xyzzy');
    expect(await screen.findByText(/Nothing found for “xyzzy”\./)).toBeInTheDocument();
    expect(screen.getByText(/Check the spelling/)).toBeInTheDocument();
    expect(screen.getByText(/Add a tag, so helpers can find your question\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask for help' })).toHaveAttribute('href', paths.newPost({ kind: 'help' }));
  });

  it('shows a clear error with "Try again" when the server fails, and tries again', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.top).mockRejectedValueOnce(new ApiError(500, 'internal', 'Something went wrong.'));
    vi.mocked(searchApi.top).mockResolvedValueOnce(top({ people: [person()] }));
    await open('/search?q=rahim');

    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('link', { name: /Rahim Uddin/ })).toBeInTheDocument();
  });
});

/* ============================================================================================ */

describe('Search: the other tabs', () => {
  it('an unknown tab in the address opens Top', async () => {
    await open('/search?q=room&tab=hacking');
    expect(await screen.findByRole('group', { name: 'Kind of result' })).toBeInTheDocument();
    expect(tab('Top')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the tab in the address (Top has none), without adding a step to Back', async () => {
    const user = userEvent.setup();
    await open('/search?q=room');
    await user.click(await screen.findByRole('button', { name: 'People' }));
    expect(query()).toEqual({ q: 'room', tab: 'people' });
    await user.click(tab('Top'));
    expect(query()).toEqual({ q: 'room' });
  });

  it('Posts: shows how many, the posts, and "Show more" brings the next page', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.posts).mockImplementation(async (_q, f) =>
      f.cursor === 'page-2' ? postsResult([post(3)], { total: 3 }) : postsResult([post(1), post(2)], { total: 3, nextCursor: 'page-2' }),
    );
    await open('/search?q=room&tab=posts');

    expect(await screen.findByText('3 posts')).toBeInTheDocument();
    expect(screen.getByText('Post number 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Post number 3')).toBeInTheDocument();
    expect(lastCall(searchApi.posts)?.[1]).toMatchObject({ cursor: 'page-2' });
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('Posts: says "1 post" for one, and "1000+" when the server stopped counting', async () => {
    vi.mocked(searchApi.posts).mockResolvedValueOnce(postsResult([post(1)]));
    const first = await open('/search?q=room&tab=posts');
    expect(await first.findByText('1 post')).toBeInTheDocument();
    first.unmount();

    vi.mocked(searchApi.posts).mockResolvedValue(postsResult([post(1)], { total: 1000 }));
    await open('/search?q=job&tab=posts');
    expect(await screen.findByText('1000+ posts')).toBeInTheDocument();
  });

  it('Posts: nothing found offers "Ask for help"', async () => {
    await open('/search?q=xyzzy&tab=posts');
    expect(await screen.findByText(/Nothing found for “xyzzy”\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask for help' })).toBeInTheDocument();
  });

  it('People: shows how many, and a name with HTML in it stays plain text', async () => {
    vi.mocked(searchApi.people).mockResolvedValue({ items: [person(), person({ id: 'person-0004', name: '<b>Bold</b> Name', city: null })], total: 2 });
    await open('/search?q=name&tab=people');
    expect(await screen.findByText('2 people')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Rahim Uddin/ })).toHaveAttribute('href', '/u/person-0002');
    expect(screen.getByText('<b>Bold</b> Name')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('People: a person who is me opens my own profile page', async () => {
    vi.mocked(searchApi.people).mockResolvedValue({ items: [person({ id: 'me-0000001', name: 'Rafi Ahmed' })], total: 1 });
    await open('/search?q=rafi&tab=people');
    expect(await screen.findByText('1 person')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Rafi Ahmed/ })).toHaveAttribute('href', '/profile');
  });

  it('Groups: shows how many and the groups, with no Filters button', async () => {
    vi.mocked(searchApi.groups).mockResolvedValue({ items: [group()], total: 1 });
    await open('/search?q=lisbon&tab=groups');
    expect(await screen.findByText('1 group')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bangladeshis in Lisbon/ })).toHaveAttribute('href', paths.group('group-0001'));
    expect(screen.queryByRole('button', { name: /^Filters/ })).not.toBeInTheDocument();
  });

  it('Jobs: shows how many and the job cards', async () => {
    vi.mocked(searchApi.jobs).mockResolvedValue({ items: [job()], nextCursor: null, total: 1 });
    await open('/search?q=berry&tab=jobs');
    expect(await screen.findByText('1 job')).toBeInTheDocument();
    expect(screen.getByText('Berry picker')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1-Tap Apply/ })).toBeInTheDocument();
  });

  it('Services: shows how many and the service cards', async () => {
    vi.mocked(searchApi.services).mockResolvedValue({ items: [service()], nextCursor: null, total: 1 });
    await open('/search?q=van&tab=services');
    expect(await screen.findByText('1 service')).toBeInTheDocument();
    expect(screen.getByText('Moving help with a van')).toBeInTheDocument();
  });

  it('keeps the old list on the screen, a little dimmed, while a new search is loading', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.people).mockResolvedValue({ items: [person({ name: 'Rahim Uddin' })], total: 1 });
    await open('/search?q=rahim&tab=people');
    expect(await screen.findByRole('link', { name: /Rahim Uddin/ })).toBeInTheDocument();

    let release: () => void = () => {};
    vi.mocked(searchApi.people).mockImplementation(
      (q) =>
        new Promise((resolve) => {
          release = () => resolve({ items: [person({ name: `Found ${q}` })], total: 1 });
        }),
    );
    await user.type(box(), 'x{Enter}');
    await waitFor(() => expect(lastCall(searchApi.people)?.[0]).toBe('rahimx'));
    // The old answer is still there (dimmed) while the new one comes.
    expect(screen.getByRole('link', { name: /Rahim Uddin/ }).closest('.transition-opacity')).toHaveClass('opacity-60');
    await act(async () => release());
    expect(await screen.findByRole('link', { name: /Found rahimx/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Rahim Uddin/ })).not.toBeInTheDocument();
  });
});

/* ============================================================================================ */

describe('Search: filters', () => {
  it('shows the Filters button on Posts, People, Jobs and Services, and not on Top or Groups', async () => {
    const user = userEvent.setup();
    await open('/search?q=room');
    expect(await screen.findByRole('group', { name: 'Kind of result' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Filters' })).not.toBeInTheDocument();
    for (const name of ['Posts', 'People', 'Jobs', 'Services']) {
      await user.click(tab(name));
      expect(await screen.findByRole('button', { name: 'Filters' })).toBeInTheDocument();
    }
    await user.click(tab('Groups'));
    expect(screen.queryByRole('button', { name: 'Filters' })).not.toBeInTheDocument();
  });

  it('counts the results inside the sheet ("Show 3 photos"), and changes nothing on the page until that button is pressed', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.posts).mockImplementation(async (_q, f) => postsResult([post(1)], { total: f.type === 'photos' ? 3 : 7 }));
    await open('/search?q=room&tab=posts');
    expect(await screen.findByText('7 posts')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    expect(await within(sheet).findByRole('button', { name: 'Show 7 posts' })).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: 'Photos' }));
    expect(await within(sheet).findByRole('button', { name: 'Show 3 posts' })).toBeInTheDocument();
    // The page behind has not changed.
    expect(query()).toEqual({ q: 'room', tab: 'posts' });
    expect(screen.getByText('7 posts')).toBeInTheDocument();
    // The count asks for one post only (it needs the total, not the posts).
    expect(lastCall(searchApi.posts)?.[1]).toMatchObject({ type: 'photos', limit: 1 });
  });

  it('applies the choices: the address, a chip, "Filters (1)" and a new question to the server', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.posts).mockImplementation(async (_q, f) => postsResult([post(1)], { total: f.type === 'photos' ? 3 : 7 }));
    await open('/search?q=room&tab=posts');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(sheet).getByRole('button', { name: 'Photos' }));
    await user.click(within(sheet).getByRole('button', { name: 'This week' }));
    await user.click(await within(sheet).findByRole('button', { name: /^Show \d+ posts?$/ }));

    expect(query()).toEqual({ q: 'room', tab: 'posts', type: 'photos', when: 'week' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const inUse = screen.getByRole('group', { name: 'Filters in use' });
    expect(within(inUse).getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
    expect(within(inUse).getByRole('button', { name: 'Remove filter: Photos' })).toHaveTextContent('Photos');
    expect(within(inUse).getByRole('button', { name: 'Remove filter: This week' })).toBeInTheDocument();
    await waitFor(() => expect(lastCall(searchApi.posts)?.[1]).toMatchObject({ type: 'photos', when: 'week' }));
    expect(await screen.findByText('3 posts')).toBeInTheDocument();
  });

  it('removes one filter with the x on its chip', async () => {
    const user = userEvent.setup();
    await open('/search?q=room&tab=posts&type=videos&city=Porto');
    const inUse = await screen.findByRole('group', { name: 'Filters in use' });
    expect(within(inUse).getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();

    await user.click(within(inUse).getByRole('button', { name: 'Remove filter: Videos' }));

    expect(query()).toEqual({ q: 'room', tab: 'posts', city: 'Porto' });
    expect(within(screen.getByRole('group', { name: 'Filters in use' })).getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove filter: Videos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter: Porto' })).toBeInTheDocument();
  });

  it('"Clear all" in the sheet puts every choice back, and applying then removes the filters from the address', async () => {
    const user = userEvent.setup();
    await open('/search?q=room&tab=posts&type=photos&city=Lisbon&sort=helpful');
    await user.click(await screen.findByRole('button', { name: 'Filters (3)' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(sheet).getByRole('button', { name: 'Photos' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(sheet).getByRole('combobox', { name: 'City' })).toHaveValue('Lisbon');

    await user.click(within(sheet).getByRole('button', { name: 'Clear all' }));
    expect(within(sheet).getByRole('button', { name: 'Everything' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(sheet).getByRole('combobox', { name: 'City' })).toHaveValue('');
    await user.click(await within(sheet).findByRole('button', { name: /^Show/ }));

    expect(query()).toEqual({ q: 'room', tab: 'posts' });
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });

  it('closing the sheet without the green button changes nothing', async () => {
    const user = userEvent.setup();
    await open('/search?q=room&tab=posts');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Filters' })).getByRole('button', { name: 'Videos' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(query()).toEqual({ q: 'room', tab: 'posts' });
    // Opening it again starts from what is on, not from the unsent choice.
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    expect(within(screen.getByRole('dialog', { name: 'Filters' })).getByRole('button', { name: 'Everything' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('People: the city filter', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.people).mockImplementation(async (_q, f) => ({ items: [person()], total: f.city === 'Porto' ? 4 : 9 }));
    await open('/search?q=ra&tab=people');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    // People have no "kind of post" filter.
    expect(within(sheet).queryByRole('group', { name: 'Kind of post' })).not.toBeInTheDocument();
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'City' }), 'Porto');
    expect(await within(sheet).findByRole('button', { name: 'Show 4 people' })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Show 4 people' }));
    expect(query()).toEqual({ q: 'ra', tab: 'people', city: 'Porto' });
    expect(lastCall(searchApi.people)?.[1]).toEqual({ city: 'Porto' });
  });

  it('Jobs: type of work, housing and pay are sent to the server and kept in the address', async () => {
    const user = userEvent.setup();
    vi.mocked(searchApi.jobs).mockImplementation(async (_q, f) => ({ items: [job()], nextCursor: null, total: f.housing ? 2 : 5 }));
    await open('/search?q=work&tab=jobs');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });

    await user.click(within(sheet).getByRole('button', { name: 'Agriculture' }));
    await user.click(within(sheet).getByRole('switch', { name: 'Housing included' }));
    await user.click(within(sheet).getByRole('button', { name: '1000 € a month' }));
    expect(await within(sheet).findByRole('button', { name: 'Show 2 jobs' })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Show 2 jobs' }));

    expect(query()).toEqual({ q: 'work', tab: 'jobs', category: 'agriculture', housing: '1', pay: '1000' });
    expect(screen.getByRole('button', { name: 'Remove filter: Housing included' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter: At least 1000 € a month' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter: Agriculture' })).toBeInTheDocument();
    await waitFor(() => expect(lastCall(searchApi.jobs)?.[1]).toMatchObject({ category: 'agriculture', housing: true, payMin: 1000 }));
  });

  it('Jobs: a tap on the words "Housing included" flips the switch too (the whole row is the tap area)', async () => {
    const user = userEvent.setup();
    await open('/search?q=work&tab=jobs');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    const housing = within(sheet).getByRole('switch', { name: 'Housing included' });
    expect(housing).toHaveAttribute('aria-checked', 'false');
    await user.click(within(sheet).getByText('Housing included'));
    expect(housing).toHaveAttribute('aria-checked', 'true');
    await user.click(housing);
    expect(housing).toHaveAttribute('aria-checked', 'false');
  });

  it('Jobs: "nothing found with these filters" tells the person to remove a filter', async () => {
    await open('/search?q=work&tab=jobs&housing=1');
    expect(await screen.findByText('Nothing found with these filters. Try removing a filter.')).toBeInTheDocument();
  });

  it('Services: type of service', async () => {
    const user = userEvent.setup();
    await open('/search?q=help&tab=services');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(sheet).getByRole('group', { name: 'Type of service' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('switch', { name: 'Housing included' })).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Electrician' }));
    await user.click(await within(sheet).findByRole('button', { name: /^Show/ }));
    expect(query()).toEqual({ q: 'help', tab: 'services', category: 'electrician' });
    await waitFor(() => expect(lastCall(searchApi.services)?.[1]).toMatchObject({ category: 'electrician' }));
  });

  it('ignores filters that are not for this tab, and values it does not know (so an edited link cannot send strange words to the server)', async () => {
    await open('/search?q=room&tab=posts&type=evil&when=forever&city=Mars&sort=random&category=agriculture&housing=1&pay=999999');
    await screen.findByRole('button', { name: 'Filters' });
    expect(screen.queryByRole('group', { name: 'Filters in use' })?.querySelectorAll('button')).toHaveLength(1);
    await waitFor(() => expect(searchApi.posts).toHaveBeenCalled());
    const sent = lastCall(searchApi.posts)?.[1] as Record<string, unknown>;
    expect(sent['type']).toBeUndefined();
    expect(sent['when']).toBeUndefined();
    expect(sent['city']).toBeUndefined();
    expect(sent['sort']).toBeUndefined();
    expect(sent['category']).toBeUndefined();
    expect(sent['housing']).toBeUndefined();
  });

  it('a job filter in the address does not reach the Posts tab, and a city filter stays when the tab changes to one that has a city', async () => {
    const user = userEvent.setup();
    await open('/search?q=room&tab=people&city=Porto&type=photos');
    expect(await screen.findByRole('button', { name: 'Remove filter: Porto' })).toBeInTheDocument();
    // "Photos" is a Posts filter: People does not show it.
    expect(screen.queryByRole('button', { name: 'Remove filter: Photos' })).not.toBeInTheDocument();
    await user.click(tab('Posts'));
    expect(screen.getByRole('button', { name: 'Remove filter: Porto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter: Photos' })).toBeInTheDocument();
  });
});

/* ============================================================================================ */

describe('Search: the page of a tag', () => {
  const asTag = (over: Partial<NonNullable<TagPage['tag']>> = {}, items: Post[] = [post(1), post(2)]) =>
    vi.mocked(searchApi.posts).mockResolvedValue(postsResult(items, { tag: { ...TAG, ...over } }));

  it('shows the tag, how many posts, and the posts, with no tabs (a tag is always about posts)', async () => {
    asTag();
    await open(`/search?q=${encodeURIComponent('#room')}`);

    expect(await screen.findByRole('heading', { level: 2, name: '#Room' })).toBeInTheDocument();
    expect(screen.getByText('2 posts')).toBeInTheDocument();
    expect(screen.getByText('Post number 1')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Kind of result' })).not.toBeInTheDocument();
    expect(lastCall(searchApi.posts)?.[0]).toBe('#room');
    // A tag page asks for posts only: no people, jobs or other kinds.
    expect(searchApi.top).not.toHaveBeenCalled();
    expect(searchApi.people).not.toHaveBeenCalled();
  });

  it('has a Report button for the tag, and a button to write a post with the tag', async () => {
    asTag();
    await open(`/search?q=${encodeURIComponent('#room')}`);
    expect(await screen.findByRole('link', { name: 'Report this tag' })).toHaveAttribute('href', paths.report('tag', 'tag-0000001'));
    expect(screen.getByRole('link', { name: 'Write a post with #Room' })).toHaveAttribute('href', paths.newPost({ tag: 'Room' }));
  });

  it('says "1 post" for one post', async () => {
    asTag({ posts: 1 }, [post(1)]);
    await open(`/search?q=${encodeURIComponent('#room')}`);
    expect(await screen.findByText('1 post')).toBeInTheDocument();
  });

  it('a hidden tag says so, shows no posts (even if the server sent some), and has no button to write a post', async () => {
    asTag({ hidden: true });
    await open(`/search?q=${encodeURIComponent('#room')}`);
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('This tag is hidden');
    expect(note).toHaveTextContent('People reported it, or our team checked it. No posts are shown for it.');
    expect(screen.queryByText('Post number 1')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Write a post/ })).not.toBeInTheDocument();
    expect(screen.queryByText('2 posts')).not.toBeInTheDocument();
    // The Report button is still there: the page itself can be reported again.
    expect(screen.getByRole('link', { name: 'Report this tag' })).toBeInTheDocument();
  });

  it('a tag nobody used yet invites the person to write the first post with it', async () => {
    vi.mocked(searchApi.posts).mockResolvedValue(postsResult([], { tag: null }));
    await open(`/search?q=${encodeURIComponent('#newword')}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Nobody has used #newword yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write a post with #newword' })).toHaveAttribute('href', paths.newPost({ tag: 'newword' }));
    expect(screen.queryByRole('link', { name: 'Report this tag' })).not.toBeInTheDocument();
  });

  it('a tag that lives only in posts this person may see (friends or group) still shows those posts, under a plain header with no Report button', async () => {
    // The server does not show such a tag to everybody (that would tell a stranger that somebody wrote it), but it does return the posts.
    vi.mocked(searchApi.posts).mockResolvedValue(postsResult([post(1)], { tag: null }));
    await open(`/search?q=${encodeURIComponent('#Quokka')}`);
    expect(await screen.findByRole('heading', { level: 2, name: '#Quokka' })).toBeInTheDocument();
    expect(screen.getByText('1 post')).toBeInTheDocument();
    expect(screen.getByText('Post number 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write a post with #Quokka' })).toHaveAttribute('href', paths.newPost({ tag: 'Quokka' }));
    expect(screen.queryByRole('link', { name: 'Report this tag' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Nobody has used/ })).not.toBeInTheDocument();
  });

  it('with a filter on, the number is in the list line only (one number on the page, not two)', async () => {
    asTag();
    await open(`/search?q=${encodeURIComponent('#room')}&type=photos`);
    expect(await screen.findByRole('heading', { level: 2, name: '#Room' })).toBeInTheDocument();
    expect(await screen.findByText('2 posts')).toBeInTheDocument();
    expect(screen.getAllByText('2 posts')).toHaveLength(1);
  });

  it('a tag nobody used, with a filter on and nothing found, asks to remove the filter (it does not claim "nobody used it")', async () => {
    vi.mocked(searchApi.posts).mockResolvedValue(postsResult([], { tag: null }));
    await open(`/search?q=${encodeURIComponent('#newword')}&type=videos`);
    expect(await screen.findByText('Nothing found with these filters. Try removing a filter.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Nobody has used/ })).not.toBeInTheDocument();
  });

  it('a tag with no visible posts for these filters says so, and still shows the tag', async () => {
    asTag({}, []);
    await open(`/search?q=${encodeURIComponent('#room')}&city=Porto`);
    expect(await screen.findByRole('heading', { level: 2, name: '#Room' })).toBeInTheDocument();
    expect(screen.getByText('Nothing found with these filters. Try removing a filter.')).toBeInTheDocument();
  });

  it('shows the filters of posts (and the count line when a filter is on)', async () => {
    asTag();
    await open(`/search?q=${encodeURIComponent('#room')}&type=photos`);
    expect(await screen.findByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    expect(await screen.findByText('2 posts', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(lastCall(searchApi.posts)?.[1]).toMatchObject({ type: 'photos' });
  });

  it('an unusable tag (a long number) is explained, and the server is not asked', async () => {
    await open(`/search?q=${encodeURIComponent('#912345678')}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'This is not a usable tag' })).toBeInTheDocument();
    expect(screen.getByText('A tag is one word with 2 to 30 letters or numbers, like #room.')).toBeInTheDocument();
    expect(searchApi.posts).not.toHaveBeenCalled();
  });

  it('a blocked word is explained the same way, and the server is not asked', async () => {
    await open(`/search?q=${encodeURIComponent('#fakevisa')}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'This is not a usable tag' })).toBeInTheDocument();
    expect(searchApi.posts).not.toHaveBeenCalled();
  });

  it('finds a Bangla tag: the word is sent as it was typed, as one standard text', async () => {
    const ghor = String.fromCodePoint(0x998, 0x9b0); // ঘর
    asTag({ name: ghor, label: ghor });
    await open(`/search?q=${encodeURIComponent(`#${ghor}`)}`);
    expect(await screen.findByRole('heading', { level: 2, name: `#${ghor}` })).toBeInTheDocument();
    expect(lastCall(searchApi.posts)?.[0]).toBe(`#${ghor}`);
  });

  it('writing "#" in the box opens the tag page (after the short wait), and the box keeps what was typed', async () => {
    const user = userEvent.setup();
    asTag();
    await open();
    await user.type(box(), '#Room');
    await waitFor(() => expect(query()).toEqual({ q: '#Room' }));
    expect(await screen.findByRole('heading', { level: 2, name: '#Room' })).toBeInTheDocument();
    expect(box()).toHaveValue('#Room');
  });
});

/* ============================================================================================ */

describe('Search: safety and privacy', () => {
  it('keeps recent searches in this phone only: nothing about them is sent to the server', async () => {
    const user = userEvent.setup();
    const sent = vi.spyOn(globalThis, 'fetch');
    await open();
    await user.type(box(), 'my private words{Enter}');
    expect(recentSearches()).toEqual(['my private words']);
    // The only calls are the mocked search ones (they carry the words, as a search must), never a "save my searches" call.
    expect(sent).not.toHaveBeenCalled();
    sent.mockRestore();
  });

  it('a click on a result remembers the search (the same text once, newest first)', async () => {
    const user = userEvent.setup();
    rememberSearch('old words');
    vi.mocked(searchApi.top).mockResolvedValue(top({ people: [person()] }));
    await open('/search?q=rahim');
    await user.click(await screen.findByRole('link', { name: /Rahim Uddin/ }));
    expect(recentSearches()).toEqual(['rahim', 'old words']);
  });

  it('shows the recent searches of this phone only to the person who is logged in (they are cleared when the person logs out)', async () => {
    rememberSearch('papers');
    const { useSession } = await import('@/lib/session');
    await open();
    expect(screen.getByRole('button', { name: 'papers' })).toBeInTheDocument();
    act(() => useSession.getState().expire());
    expect(recentSearches()).toEqual([]);
  });
});
