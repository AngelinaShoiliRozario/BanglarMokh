import type { Conversation, Story } from '@banglarmokh/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { chatsApi, storiesApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { paths } from '@/lib/paths';
import { loginAsMe, renderApp } from '@/test-utils';
import { StoryViewer } from './StoryViewer';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    storiesApi: { ...actual.storiesApi, byAuthor: vi.fn(), view: vi.fn(), like: vi.fn(), unlike: vi.fn(), remove: vi.fn() },
    chatsApi: { ...actual.chatsApi, direct: vi.fn(), send: vi.fn() },
  };
});

const AUTHOR = 'tanvir-0001';

function story(n: number, over: Partial<Story> = {}): Story {
  return {
    id: `story-00000${n}`,
    author: { id: AUTHOR, name: 'Tanvir Hasan', avatarUrl: null, city: 'Porto' },
    mediaUrl: null,
    bgColor: 'green',
    caption: `Caption number ${n}`,
    link: null,
    audience: 'friends',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    viewer: { seen: false, liked: false },
    ...over,
  };
}

function Pages() {
  return (
    <Routes>
      <Route path="/stories/:userId" element={<StoryViewer />} />
      <Route path="/" element={<p>home page</p>} />
    </Routes>
  );
}
const open = (userId = AUTHOR) => renderApp(<Pages />, `/stories/${userId}`);
const serve = (...items: Story[]) => vi.mocked(storiesApi.byAuthor).mockResolvedValue({ items });
const progress = (n: number, total: number) => screen.findByRole('img', { name: `Story ${n} of ${total}` });

beforeEach(() => {
  loginAsMe();
  useToast.setState({ message: null });
  vi.mocked(storiesApi.byAuthor).mockReset();
  vi.mocked(storiesApi.view).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(storiesApi.like).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(storiesApi.unlike).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(storiesApi.remove).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(chatsApi.direct).mockReset().mockResolvedValue({ id: 'chat-0000001' } as Conversation);
  vi.mocked(chatsApi.send).mockReset();
  serve(story(1));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('opening a story', () => {
  it('shows "not found" for a bad address and asks the server nothing', async () => {
    await open('x');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(storiesApi.byAuthor).not.toHaveBeenCalled();
  });

  it('shows the name, the text and one progress bar for each story', async () => {
    serve(story(1), story(2), story(3));
    await open();
    expect(await progress(1, 3)).toBeInTheDocument();
    expect(screen.getByText('Tanvir Hasan')).toBeInTheDocument();
    expect(screen.getByText('Caption number 1')).toBeInTheDocument();
  });

  it('starts at the first story you have not seen yet', async () => {
    serve(story(1, { viewer: { seen: true, liked: false } }), story(2, { viewer: { seen: true, liked: false } }), story(3));
    await open();
    expect(await progress(3, 3)).toBeInTheDocument();
    expect(screen.getByText('Caption number 3')).toBeInTheDocument();
  });

  it('shows a message when the person has no stories', async () => {
    serve();
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent('There are no stories to show right now.');
  });

  it('shows the error and a retry button when the stories cannot be loaded', async () => {
    vi.mocked(storiesApi.byAuthor).mockRejectedValueOnce(new ApiError(0, 'network', 'offline')).mockResolvedValue({ items: [story(1)] });
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Caption number 1')).toBeInTheDocument();
  });

  it('only shows a picture that comes from our own uploads', async () => {
    serve(story(1, { mediaUrl: 'https://evil.example/pixel.png' }));
    await open();
    await screen.findByText('Caption number 1');
    expect(screen.queryByRole('img', { name: /Story photo/ })).not.toBeInTheDocument();
  });

  it('shows our own upload as the picture', async () => {
    serve(story(1, { mediaUrl: '/uploads/0123456789abcdef0123456789abcdef.webp' }));
    await open();
    expect(await screen.findByRole('img', { name: 'Story photo from Tanvir Hasan' })).toHaveAttribute('src', '/uploads/0123456789abcdef0123456789abcdef.webp');
  });
});

describe('seen', () => {
  it('tells the server once for each story, however often you go back and forth', async () => {
    serve(story(1), story(2));
    const user = userEvent.setup();
    await open();
    await progress(1, 2);
    await waitFor(() => expect(storiesApi.view).toHaveBeenCalledTimes(1));

    await user.keyboard('{ArrowRight}');
    await progress(2, 2);
    await user.keyboard('{ArrowLeft}');
    await progress(1, 2);
    await user.keyboard('{ArrowRight}');
    await progress(2, 2);

    expect(vi.mocked(storiesApi.view).mock.calls.map(([id]) => id)).toEqual(['story-000001', 'story-000002']);
  });

  it('never marks your own stories as seen', async () => {
    loginAsMe({ id: AUTHOR });
    await open();
    await screen.findByText('Caption number 1');
    expect(storiesApi.view).not.toHaveBeenCalled();
  });
});

describe('moving between stories', () => {
  it('the right and left arrow keys move, and the last story closes the viewer', async () => {
    serve(story(1), story(2));
    const user = userEvent.setup();
    await open();
    await progress(1, 2);

    await user.keyboard('{ArrowRight}');
    expect(await progress(2, 2)).toBeInTheDocument();
    expect(screen.getByText('Caption number 2')).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(await progress(1, 2)).toBeInTheDocument();

    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('Escape closes the viewer', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByText('Caption number 1');
    await user.keyboard('{Escape}');
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('the "Next story" button works with the keyboard or a screen reader (a click without any press before it)', async () => {
    serve(story(1), story(2));
    await open();
    await progress(1, 2);

    fireEvent.click(screen.getByRole('button', { name: 'Next story' }));

    expect(await progress(2, 2)).toBeInTheDocument();
  });

  it('a long press only pauses: the click that comes after it does not change the story', async () => {
    serve(story(1), story(2));
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    await open();
    await progress(1, 2);
    const next = screen.getByRole('button', { name: 'Next story' });

    fireEvent.pointerDown(next);
    now += 700; // held for 0.7 seconds
    fireEvent.pointerUp(next);
    fireEvent.click(next);
    expect(await progress(1, 2)).toBeInTheDocument();

    // A short tap right after goes on as normal.
    now += 1000;
    fireEvent.pointerDown(next);
    now += 80;
    fireEvent.pointerUp(next);
    fireEvent.click(next);
    expect(await progress(2, 2)).toBeInTheDocument();
  });

  it('keys typed in the reply box do not move the story', async () => {
    serve(story(1), story(2));
    const user = userEvent.setup();
    await open();
    await user.type(await screen.findByLabelText('Reply to Tanvir'), 'ok{ArrowRight}');
    expect(await progress(1, 2)).toBeInTheDocument();
  });
});

describe('the link on a story', () => {
  const withLink = (url: string) => story(1, { link: { url, title: 'Portuguese class' } });

  it('shows the full address and a warning before opening, and opens in a new tab without sharing anything', async () => {
    serve(withLink('https://example.org/class'));
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: /Portuguese class/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Open this link?' });
    expect(within(dialog).getByText('example.org/class')).toBeInTheDocument();
    expect(within(dialog).getByText(/Only open links you trust/)).toBeInTheDocument();
    const go = within(dialog).getByRole('link', { name: 'Open link' });
    expect(go).toHaveAttribute('href', 'https://example.org/class');
    expect(go).toHaveAttribute('target', '_blank');
    expect(go.getAttribute('rel')).toBe('noopener noreferrer nofollow');
  });

  it('the Cancel button closes the sheet and the link is not followed', async () => {
    serve(withLink('https://example.org/class'));
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: /Portuguese class/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['a javascript: address', 'javascript:alert(document.cookie)'],
    ['a data: address', 'data:text/html,<script>alert(1)</script>'],
    ['a plain http address', 'http://example.org/class'],
    ['an address with a password inside', 'https://user:secret@example.org/class'],
    ['an address that is not a web address at all', 'not a link'],
    ['a file: address', 'file:///etc/passwd'],
  ])('never turns %s into something to press', async (_name, url) => {
    serve(withLink(url));
    await open();
    await screen.findByText('Caption number 1');
    expect(screen.queryByRole('button', { name: /Portuguese class/ })).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
  });
});

describe('replying and liking', () => {
  it('sends a reply as a message to the author', async () => {
    vi.mocked(chatsApi.send).mockResolvedValue({ id: 'm1' } as never);
    const user = userEvent.setup();
    await open();
    const box = await screen.findByLabelText('Reply to Tanvir');
    const send = screen.getByRole('button', { name: 'Send reply' });
    expect(send).toBeDisabled();

    await user.type(box, '  Great photo!  ');
    await user.click(send);

    await waitFor(() => expect(chatsApi.send).toHaveBeenCalledWith('chat-0000001', { type: 'text', text: 'Great photo!' }));
    expect(chatsApi.direct).toHaveBeenCalledWith(AUTHOR);
    await waitFor(() => expect(box).toHaveValue(''));
    expect(useToast.getState().message).toBe('Your reply was sent as a message.');
  });

  it('keeps the text and shows the reason when the reply cannot be sent', async () => {
    vi.mocked(chatsApi.direct).mockRejectedValue(new ApiError(403, 'forbidden', 'Only friends can chat'));
    const user = userEvent.setup();
    await open();
    const box = await screen.findByLabelText('Reply to Tanvir');
    await user.type(box, 'Hello');
    await user.click(screen.getByRole('button', { name: 'Send reply' }));

    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(box).toHaveValue('Hello');
    expect(chatsApi.send).not.toHaveBeenCalled();
  });

  it('likes and unlikes (the heart changes at once)', async () => {
    const user = userEvent.setup();
    await open();
    const heart = await screen.findByRole('button', { name: 'Like story' });
    expect(heart).toHaveAttribute('aria-pressed', 'false');

    await user.click(heart);

    expect(await screen.findByRole('button', { name: 'Remove like' })).toHaveAttribute('aria-pressed', 'true');
    expect(storiesApi.like).toHaveBeenCalledWith('story-000001');

    await user.click(screen.getByRole('button', { name: 'Remove like' }));
    expect(storiesApi.unlike).toHaveBeenCalledWith('story-000001');
  });

  it('puts the heart back when the server says no', async () => {
    vi.mocked(storiesApi.like).mockRejectedValue(new ApiError(500, 'internal', 'Oops'));
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Like story' }));
    expect(await screen.findByRole('button', { name: 'Like story' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('your own story', () => {
  beforeEach(() => loginAsMe({ id: AUTHOR }));

  it('shows "Your story", and no reply box and no like button', async () => {
    await open();
    expect(await screen.findByText('Your story')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Reply to/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Like story' })).not.toBeInTheDocument();
  });

  it('asks before deleting, and deletes only after "Delete story"', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Story options' }));

    const dialog = await screen.findByRole('dialog');
    expect(storiesApi.remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete story' }));

    await waitFor(() => expect(storiesApi.remove).toHaveBeenCalledWith('story-000001'));
    expect(await screen.findByText('home page')).toBeInTheDocument();
    expect(useToast.getState().message).toBe('Your story was deleted.');
  });
});

describe('somebody else’s story', () => {
  it('the three dots open the report screen for this story', async () => {
    await open();
    expect(await screen.findByRole('link', { name: 'Story options' })).toHaveAttribute('href', paths.report('story', 'story-000001'));
  });
});
