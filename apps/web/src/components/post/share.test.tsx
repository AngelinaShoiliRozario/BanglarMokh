import type { Conversation, Friend, Post } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { chatsApi, friendsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { loginAsMe, renderApp } from '@/test-utils';
import { PostCard } from './PostCard';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    chatsApi: { ...actual.chatsApi, list: vi.fn(), direct: vi.fn(), send: vi.fn() },
    friendsApi: { ...actual.friendsApi, list: vi.fn() },
  };
});

function post(over: Partial<Post> = {}): Post {
  return {
    id: 'post-0000001',
    kind: 'post',
    text: 'A private text that must never travel inside a link.',
    topic: null,
    tags: [],
    audience: 'public',
    group: null,
    city: 'Lisbon',
    author: { id: 'person-0009', name: 'Sumaiya Akter', avatarUrl: null, city: 'Lisbon' },
    media: [],
    likeCount: 2,
    replyCount: 1,
    shareCount: 0,
    viewCount: 0,
    solved: false,
    solution: null,
    viewer: { liked: false, saved: false, following: false },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

const RAHIM: Friend = { user: { id: 'friend-0001', name: 'Rahim Uddin', avatarUrl: null, city: 'Lisbon' }, online: false, lastActiveAt: null };
const TANVIR: Friend = { user: { id: 'friend-0002', name: 'Tanvir Hasan', avatarUrl: null, city: 'Porto' }, online: true, lastActiveAt: null };

function chat(over: Partial<Conversation> = {}): Conversation {
  return {
    id: 'chat-group-01',
    kind: 'group',
    title: 'Lisbon Rooms',
    photoUrl: null,
    preview: [],
    peer: null,
    peerOnline: false,
    memberCount: 12,
    lastMessage: null,
    unreadCount: 0,
    muted: false,
    context: null,
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

const GROUP = chat();

/** Draws one post and opens its Share sheet. */
async function openShare(p: Post = post()) {
  const user = userEvent.setup();
  await renderApp(<PostCard post={p} />);
  await user.click(screen.getByRole('button', { name: 'Share' }));
  const dialog = await screen.findByRole('dialog', { name: 'Share this post' });
  return { user, dialog };
}

const setShare = (fn: unknown) => Object.defineProperty(navigator, 'share', { value: fn, configurable: true, writable: true });

beforeEach(() => {
  for (const fn of [chatsApi.list, chatsApi.direct, chatsApi.send, friendsApi.list]) vi.mocked(fn).mockReset();
  vi.mocked(chatsApi.list).mockResolvedValue({ items: [GROUP, chat({ id: 'chat-direct-01', kind: 'direct', title: 'Rahim Uddin' })] });
  vi.mocked(friendsApi.list).mockResolvedValue({ items: [RAHIM, TANVIR], total: 2 });
  useToast.getState().clear();
  loginAsMe();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
});

describe('Share button under a post', () => {
  it('every post has a Share button, and it opens the "Share this post" sheet', async () => {
    await openShare();
    expect(screen.getByRole('dialog', { name: 'Share this post' })).toBeInTheDocument();
  });

  it('a public post can be shared by link: "Copy link" copies our own address and the post id', async () => {
    const { user, dialog } = await openShare();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(within(dialog).getByRole('button', { name: /Copy link/ }));
    await waitFor(() => expect(write).toHaveBeenCalledWith(`${window.location.origin}/post/post-0000001`));
    expect(useToast.getState().message).toBe('Post link copied');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('the link never carries the text of the post (security: nothing private leaks into a link)', async () => {
    const { user, dialog } = await openShare(post({ text: 'My phone is 912345678 and my password is hunter2' }));
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(within(dialog).getByRole('button', { name: /Copy link/ }));
    await waitFor(() => expect(write).toHaveBeenCalled());
    const link = String(write.mock.calls[0]?.[0]);
    expect(link).not.toMatch(/912345678|hunter2|phone|password/);
    expect(new URL(link).pathname).toBe('/post/post-0000001');
  });

  it('a strange post id is encoded, so it can never change the address (security)', async () => {
    const { user, dialog } = await openShare(post({ id: 'a/../b?x=1#y' }));
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(within(dialog).getByRole('button', { name: /Copy link/ }));
    await waitFor(() => expect(write).toHaveBeenCalled());
    const url = new URL(String(write.mock.calls[0]?.[0]));
    expect(url.origin).toBe(window.location.origin);
    expect(url.search).toBe('');
    expect(url.hash).toBe('');
    expect(url.pathname).toBe('/post/a%2F..%2Fb%3Fx%3D1%23y');
  });

  it('says so, and stays open, when the phone does not allow copying', async () => {
    const { user, dialog } = await openShare();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await user.click(within(dialog).getByRole('button', { name: /Copy link/ }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(useToast.getState().message).toBe('Could not copy the link. Please try again.');
    expect(screen.getByRole('dialog', { name: 'Share this post' })).toBeInTheDocument();
  });

  it.each(['friends', 'group'] as const)('a "%s" post has no link at all, because the people who get the link could not open it', async (audience) => {
    const { dialog } = await openShare(post({ audience, group: audience === 'group' ? { id: 'group-0001', name: 'Lisbon Rooms' } : null }));
    expect(within(dialog).queryByRole('button', { name: /Copy link/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /More apps/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/This post is not public, so there is no link to share/)).toBeInTheDocument();
    // It can still be sent in a chat.
    expect(await within(dialog).findByRole('button', { name: /Rahim Uddin/ })).toBeInTheDocument();
  });

  it('"More apps" is only offered when the phone has its own share menu', async () => {
    const first = await openShare();
    expect(within(first.dialog).queryByRole('button', { name: /More apps/ })).not.toBeInTheDocument();
  });

  it('"More apps" opens the share menu of the phone with the link only', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setShare(share);
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: /More apps/ }));
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/post/post-0000001` })));
    expect(Object.keys(share.mock.calls[0]?.[0] as object).sort()).toEqual(['title', 'url']);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closing the phone share menu is not an error', async () => {
    setShare(vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError')));
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: /More apps/ }));
    await waitFor(() => expect(navigator.share).toHaveBeenCalled());
    expect(useToast.getState().message).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Share this post' })).toBeInTheDocument();
  });

  it('any other share problem shows an error', async () => {
    setShare(vi.fn().mockRejectedValue(new Error('boom')));
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: /More apps/ }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
  });
});

describe('Send a post in a chat', () => {
  it('lists the groups and the friends, but not a second row for a one-to-one chat', async () => {
    const { dialog } = await openShare();
    expect(await within(dialog).findByRole('button', { name: /Lisbon Rooms/ })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('button', { name: /Rahim Uddin/ })).toHaveLength(1);
    expect(within(dialog).getByRole('button', { name: /Tanvir Hasan/ })).toBeInTheDocument();
  });

  it('sends the post to a friend: opens the one-to-one chat, then sends the post by its id only', async () => {
    vi.mocked(chatsApi.direct).mockResolvedValue(chat({ id: 'chat-direct-77', kind: 'direct', title: 'Rahim Uddin' }));
    vi.mocked(chatsApi.send).mockResolvedValue({ id: 'message-0001' } as never);
    const { user, dialog } = await openShare();
    await user.click(await within(dialog).findByRole('button', { name: /Rahim Uddin/ }));
    await waitFor(() => expect(chatsApi.send).toHaveBeenCalledWith('chat-direct-77', { type: 'post', postId: 'post-0000001' }));
    expect(chatsApi.direct).toHaveBeenCalledWith('friend-0001');
    expect(useToast.getState().message).toBe('Sent to Rahim Uddin');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sends the post to a group chat at once', async () => {
    vi.mocked(chatsApi.send).mockResolvedValue({ id: 'message-0002' } as never);
    const { user, dialog } = await openShare();
    await user.click(await within(dialog).findByRole('button', { name: /Lisbon Rooms/ }));
    await waitFor(() => expect(chatsApi.send).toHaveBeenCalledWith('chat-group-01', { type: 'post', postId: 'post-0000001' }));
    expect(chatsApi.direct).not.toHaveBeenCalled();
    expect(useToast.getState().message).toBe('Sent to Lisbon Rooms');
  });

  it('keeps the sheet open and shows the reason when sending fails', async () => {
    vi.mocked(chatsApi.send).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, dialog } = await openShare();
    await user.click(await within(dialog).findByRole('button', { name: /Lisbon Rooms/ }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(screen.getByRole('dialog', { name: 'Share this post' })).toBeInTheDocument();
  });

  it('while one send is running every row is switched off, so a double tap sends only once', async () => {
    let finish: (v: never) => void = () => {};
    vi.mocked(chatsApi.send).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user, dialog } = await openShare();
    const row = await within(dialog).findByRole('button', { name: /Lisbon Rooms/ });
    await user.click(row);
    await waitFor(() => expect(row).toBeDisabled());
    await user.click(row);
    expect(chatsApi.send).toHaveBeenCalledTimes(1);
    finish({ id: 'message-0003' } as never);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('the search box narrows the list by name', async () => {
    const { user, dialog } = await openShare();
    await within(dialog).findByRole('button', { name: /Rahim Uddin/ });
    await user.type(within(dialog).getByLabelText('Search chats'), 'tanv');
    expect(within(dialog).queryByRole('button', { name: /Rahim Uddin/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Lisbon Rooms/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Tanvir Hasan/ })).toBeInTheDocument();
  });

  it('with no friends and no groups it explains what to do', async () => {
    vi.mocked(chatsApi.list).mockResolvedValue({ items: [] });
    vi.mocked(friendsApi.list).mockResolvedValue({ items: [], total: 0 });
    const { dialog } = await openShare();
    expect(await within(dialog).findByText('No chats yet. Add friends first, then you can send posts to them.')).toBeInTheDocument();
  });
});
