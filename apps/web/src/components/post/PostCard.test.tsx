import type { Post, Reply } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postsApi } from '@/lib/api/endpoints';
import { loginAsMe, renderApp } from '@/test-utils';
import { PostCard } from './PostCard';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, postsApi: { ...actual.postsApi, replies: vi.fn(), reply: vi.fn(), like: vi.fn(), unlike: vi.fn() } };
});

const file = (n: number) => `/uploads/${String(n).padStart(32, 'a')}.webp`;
const photo = (n: number, width = 1600, height = 1000) => ({ type: 'image' as const, url: file(n), durationSec: null, width, height });

function post(over: Partial<Post> = {}): Post {
  return {
    id: 'post-0000001',
    kind: 'post',
    text: 'Sunday at Praça do Comércio, what a day!',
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

function reply(over: Partial<Reply> = {}): Reply {
  return {
    id: 'reply-0000001',
    postId: 'post-0000001',
    author: { id: 'person-0003', name: 'Tanvir Hasan', avatarUrl: null, city: 'Porto' },
    text: 'Looks great!',
    mentions: [],
    helpfulCount: 0,
    viewerHelpful: false,
    isSolution: false,
    parentId: null,
    depth: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

beforeEach(() => {
  vi.mocked(postsApi.replies).mockReset().mockResolvedValue({ items: [reply()] });
  vi.mocked(postsApi.reply).mockReset();
  loginAsMe();
});

describe('PostCard: the Facebook-style box', () => {
  it('shows the person, the words and the three equal buttons', async () => {
    await renderApp(<PostCard post={post()} />);
    expect(screen.getByRole('link', { name: 'Sumaiya Akter' })).toHaveAttribute('href', '/u/person-0009');
    expect(screen.getByText('Sunday at Praça do Comércio, what a day!')).toBeInTheDocument();
    for (const name of ['Helpful', 'Comment', 'Share']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('shows the counts row only when there is something to count', async () => {
    const quiet = await renderApp(<PostCard post={post()} />);
    expect(screen.queryByText(/comment$|comments$|shares?$/)).not.toBeInTheDocument();
    quiet.unmount();
    await renderApp(<PostCard post={post({ likeCount: 12, replyCount: 4, shareCount: 1 })} />);
    expect(screen.getByRole('img', { name: '12 Helpful' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4 comments' })).toBeInTheDocument();
    expect(screen.getByText('1 share')).toBeInTheDocument();
  });

  it('photos are drawn in a grid, and the whole grid opens the post page', async () => {
    await renderApp(<PostCard post={post({ media: [photo(1), photo(2), photo(3)] })} />);
    const link = screen.getByRole('link', { name: 'Open the post with 3 photos' });
    expect(link).toHaveAttribute('href', '/post/post-0000001');
    expect(within(link).getAllByRole('img')).toHaveLength(3);
  });

  it('a post with only photos (no words) shows the photos and no empty text line', async () => {
    const { container } = await renderApp(<PostCard post={post({ text: '', media: [photo(1), photo(2)] })} />);
    expect(screen.getByRole('link', { name: 'Open the post with 2 photos' })).toBeInTheDocument();
    // The line with the words is not drawn at all (the small grey line under the name is a different paragraph).
    expect(container.querySelector('p.whitespace-pre-wrap')).toBeNull();
  });

  it('a picture whose address is not one of our own uploads is never drawn (security)', async () => {
    await renderApp(<PostCard post={post({ media: [{ type: 'image', url: 'https://evil.test/x.png', durationSec: null, width: 10, height: 10 }, photo(2)] })} />);
    const imgs = screen.getAllByRole('img');
    expect(imgs).toHaveLength(1);
    expect(imgs[0]?.getAttribute('src')).toContain('/uploads/');
  });

  it('on the post page every picture is shown in full and is not a link', async () => {
    await renderApp(<PostCard post={post({ media: Array.from({ length: 7 }, (_, i) => photo(i + 1)) })} detail />);
    expect(screen.getAllByRole('img')).toHaveLength(7);
    expect(screen.queryByRole('link', { name: /Open the post/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^\+\d+$/)).not.toBeInTheDocument();
  });

  it('a help post shows the answers line and no like / comment / share buttons', async () => {
    await renderApp(<PostCard post={post({ kind: 'help', topic: 'papers', replyCount: 2 })} />);
    expect(screen.getByRole('button', { name: /2 answers · Not solved yet/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Comment' })).not.toBeInTheDocument();
    expect(screen.getByText('Ask for help')).toBeInTheDocument();
  });

  it('the tags are drawn: Solved first, no "Ask for help" once solved, and the topic', async () => {
    await renderApp(<PostCard post={post({ kind: 'help', topic: 'housing', solved: true, replyCount: 1, solution: { id: 'reply-0000001', text: 'Try the Junta office.', author: { id: 'person-0003', name: 'Tanvir Hasan', avatarUrl: null, city: null } } })} />);
    expect(screen.getByText('Solved')).toBeInTheDocument();
    expect(screen.queryByText('Ask for help')).not.toBeInTheDocument();
    expect(screen.getByText(/BEST ANSWER · Tanvir Hasan/)).toBeInTheDocument();
  });
});

describe('PostCard: the Comment button opens the comments only', () => {
  it('opens a "Comments" panel with the comments and the comment bar, without repeating the post', async () => {
    const user = userEvent.setup();
    await renderApp(<PostCard post={post({ replyCount: 1, media: [photo(1), photo(2)] })} />);
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    const panel = await screen.findByRole('dialog', { name: 'Comments' });
    expect(await within(panel).findByText('Looks great!')).toBeInTheDocument();
    expect(within(panel).getByRole('combobox', { name: 'Write a comment' })).toBeInTheDocument();
    // The post itself is not inside the panel: no post text, no photos.
    expect(within(panel).queryByText('Sunday at Praça do Comércio, what a day!')).not.toBeInTheDocument();
    expect(within(panel).queryAllByRole('img', { name: /Photo \d of 2/ })).toHaveLength(0);
  });

  it('the Comment button puts the cursor in the comment bar; the count line opens the list without the keyboard', async () => {
    const user = userEvent.setup();
    await renderApp(<PostCard post={post({ replyCount: 1 })} />);
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    const writing = await screen.findByRole('dialog', { name: 'Comments' });
    await waitFor(() => expect(within(writing).getByRole('combobox', { name: 'Write a comment' })).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('"N comments" opens the same panel for reading', async () => {
    const user = userEvent.setup();
    await renderApp(<PostCard post={post({ replyCount: 1 })} />);
    await user.click(screen.getByRole('button', { name: '1 comment' }));
    const panel = await screen.findByRole('dialog', { name: 'Comments' });
    expect(within(panel).getByRole('combobox', { name: 'Write a comment' })).not.toHaveFocus();
  });

  it('writing a comment sends it to this post and shows it at once', async () => {
    const user = userEvent.setup();
    vi.mocked(postsApi.replies).mockResolvedValue({ items: [] });
    vi.mocked(postsApi.reply).mockResolvedValue(reply({ id: 'reply-0000009', text: 'Nice one', author: { id: 'me-0000001', name: 'Rafi Ahmed', avatarUrl: null, city: 'Lisbon' } }));
    await renderApp(<PostCard post={post()} />);
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    const panel = await screen.findByRole('dialog', { name: 'Comments' });
    expect(await within(panel).findByText('No comments yet. Be the first to comment.')).toBeInTheDocument();
    await user.type(within(panel).getByRole('combobox', { name: 'Write a comment' }), 'Nice one');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith('post-0000001', 'Nice one', undefined));
    expect(await within(panel).findByText('Nice one')).toBeInTheDocument();
  });
});

describe('PostCard: preview', () => {
  it('draws the pictures of the create-post screen and mounts no pop-ups', async () => {
    await renderApp(
      <PostCard
        post={post({ id: 'preview' })}
        preview={{ pictures: [{ src: 'blob:http://localhost/one', width: 800, height: 600 }, { src: 'blob:http://localhost/two', width: 800, height: 600 }], video: null }}
      />,
    );
    const imgs = screen.getAllByRole('img');
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(['blob:http://localhost/one', 'blob:http://localhost/two']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
