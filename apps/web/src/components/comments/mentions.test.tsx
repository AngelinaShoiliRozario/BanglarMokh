import type { Post, Reply, UserBrief } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postsApi } from '@/lib/api/endpoints';
import { loginAsMe, renderApp } from '@/test-utils';
import { CommentsSheet } from './CommentsSheet';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, postsApi: { ...actual.postsApi, replies: vi.fn(), reply: vi.fn(), mentionSuggestions: vi.fn() } };
});

/** Ids that look like real ones: the app only draws a mention as a link when the id is a real UUID. */
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const person = (n: number, name: string, city: string | null = 'Lisbon'): UserBrief => ({ id: uuid(n), name, avatarUrl: null, city });
const JANNAT = person(1, 'Jannat Ara', 'Porto');
const RAFI = person(2, 'Rafi Ahmed');
const TANVIR = person(3, 'Tanvir Hasan');
const NUSRAT = person(4, 'Nusrat Jahan');
const IMRAN = person(5, 'Imran Hossain');
const MIM = person(6, 'Mim Akter');
const SUMAIYA = person(7, 'Sumaiya Akter');
const OWNER = person(9, 'Post Owner');

function post(over: Partial<Post> = {}): Post {
  return {
    id: '99999999-0000-4000-8000-000000000000',
    kind: 'post',
    text: 'The text of the post',
    topic: null,
    tags: [],
    audience: 'public',
    group: null,
    city: 'Lisbon',
    author: OWNER,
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

function reply(id: string, author: UserBrief, text: string, over: Partial<Reply> = {}): Reply {
  return { id, postId: post().id, author, text, mentions: [], helpfulCount: 0, viewerHelpful: false, isSolution: false, parentId: null, depth: 0, createdAt: '2026-12-01T10:00:00.000Z', ...over };
}

async function open(items: Reply[] = [], people: UserBrief[] = [JANNAT, TANVIR, NUSRAT]) {
  vi.mocked(postsApi.replies).mockResolvedValue({ items });
  vi.mocked(postsApi.mentionSuggestions).mockResolvedValue({ items: people });
  const user = userEvent.setup();
  await renderApp(<CommentsSheet post={post()} onClose={() => {}} />);
  const panel = await screen.findByRole('dialog', { name: 'Comments' });
  const box = await within(panel).findByRole('combobox', { name: 'Write a comment' });
  return { user, panel, box };
}

beforeEach(() => {
  for (const fn of [postsApi.replies, postsApi.reply, postsApi.mentionSuggestions]) vi.mocked(fn).mockReset();
  loginAsMe({ id: uuid(100), name: 'Me Myself' });
});

describe('Comments: loading skeleton', () => {
  it('shows grey outlines of comments (not a spinner) while the comments load', async () => {
    let finish: (v: { items: Reply[] }) => void = () => {};
    vi.mocked(postsApi.replies).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderApp(<CommentsSheet post={post()} onClose={() => {}} />);
    const panel = await screen.findByRole('dialog', { name: 'Comments' });
    const loading = within(panel).getByRole('status');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(loading).toHaveTextContent('Loading');
    // Six grey rows, each hidden from screen readers (the "Loading" word is the only thing they hear).
    expect(loading.querySelectorAll('[aria-hidden="true"]')).toHaveLength(6);
    // The pulse stops when the phone asks for less movement.
    expect(loading.querySelector('.animate-pulse')?.className).toContain('motion-reduce:animate-none');
    finish({ items: [reply('11111111-0000-4000-8000-000000000000', TANVIR, 'Hello there')] });
    expect(await within(panel).findByText('Hello there')).toBeInTheDocument();
    expect(within(panel).queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Comments: a mention inside a comment', () => {
  it('is a link to the profile of that person, and the rest of the text stays plain', async () => {
    const text = 'Thanks @Jannat Ara, it worked!';
    const items = [reply('11111111-0000-4000-8000-000000000000', TANVIR, text, { mentions: [{ userId: JANNAT.id, start: 7, length: 11 }] })];
    const { panel } = await open(items);
    const link = within(panel).getByRole('link', { name: '@Jannat Ara' });
    expect(link).toHaveAttribute('href', `/u/${JANNAT.id}`);
    expect(link.parentElement).toHaveTextContent(text);
  });

  it('is plain text when the place does not fit the text or the id is not a real id (it can never point somewhere else)', async () => {
    const items = [
      reply('11111111-0000-4000-8000-000000000001', TANVIR, 'Thanks @Jannat Ara', { mentions: [{ userId: JANNAT.id, start: 40, length: 11 }] }),
      reply('11111111-0000-4000-8000-000000000002', NUSRAT, 'Hi @Rafi Ahmed', { mentions: [{ userId: '../admin', start: 3, length: 11 }] }),
    ];
    const { panel } = await open(items);
    expect(within(panel).queryByRole('link', { name: /^@/ })).not.toBeInTheDocument();
    expect(within(panel).getByText('Thanks @Jannat Ara')).toBeInTheDocument();
    expect(within(panel).getByText('Hi @Rafi Ahmed')).toBeInTheDocument();
  });

  it('keeps Bangla text and a Bangla name exactly as written', async () => {
    const bangla = person(8, 'রফিক আহমেদ');
    const text = 'ধন্যবাদ @রফিক আহমেদ!';
    const start = text.indexOf('@');
    const { panel } = await open([reply('11111111-0000-4000-8000-000000000003', TANVIR, text, { mentions: [{ userId: bangla.id, start, length: 1 + bangla.name.length }] })]);
    expect(within(panel).getByRole('link', { name: '@রফিক আহমেদ' })).toHaveAttribute('href', `/u/${bangla.id}`);
    expect(within(panel).getByText(/ধন্যবাদ/)).toBeInTheDocument();
  });
});

describe('Comments: writing a mention', () => {
  it('"@" opens a list of people; tapping one writes "@Name " and the comment is sent with the place of the name', async () => {
    const { user, panel, box } = await open();
    await user.type(box, 'Thanks @Jan');
    const list = await within(panel).findByRole('listbox', { name: 'People you can mention' });
    expect(within(list).getAllByRole('option')).toHaveLength(3);
    // The name and the city of each person are shown.
    expect(within(list).getByRole('option', { name: /Jannat Ara/ })).toHaveTextContent('Porto');
    expect(postsApi.mentionSuggestions).toHaveBeenCalledWith(post().id, expect.any(String), expect.anything());
    await waitFor(() => expect(postsApi.mentionSuggestions).toHaveBeenLastCalledWith(post().id, 'Jan', expect.anything()));

    await user.click(within(list).getByRole('option', { name: /Jannat Ara/ }));
    expect(box).toHaveValue('Thanks @Jannat Ara ');
    expect(box).toHaveFocus();
    expect(within(panel).queryByRole('listbox')).not.toBeInTheDocument();

    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-000000000010', person(100, 'Me Myself'), 'Thanks @Jannat Ara it worked', { mentions: [{ userId: JANNAT.id, start: 7, length: 11 }] }));
    await user.type(box, 'it worked');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith(post().id, 'Thanks @Jannat Ara it worked', undefined, [{ userId: JANNAT.id, start: 7, length: 11 }]));
    // The new comment shows the name as a link.
    expect(await within(panel).findByRole('link', { name: '@Jannat Ara' })).toBeInTheDocument();
  });

  it('works with the keyboard: arrows choose, Enter picks, Escape closes only the list', async () => {
    const { user, panel, box } = await open();
    await user.type(box, '@');
    const list = await within(panel).findByRole('listbox');
    const options = within(list).getAllByRole('option');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box).toHaveAttribute('aria-controls', list.id);
    expect(box).toHaveAttribute('aria-activedescendant', options[0]!.id);
    await user.keyboard('{ArrowDown}');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(box).toHaveAttribute('aria-activedescendant', options[1]!.id);
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(options[2]).toHaveAttribute('aria-selected', 'true'); // wraps around

    await user.keyboard('{Escape}');
    expect(within(panel).queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Comments' })).toBeInTheDocument(); // the comments panel stays open

    await user.type(box, 'T'); // typing again opens it again
    await within(panel).findByRole('listbox');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(box).toHaveValue('@Tanvir Hasan ');
    expect(postsApi.reply).not.toHaveBeenCalled(); // Enter picked a name; it did not send the comment
  });

  it('a name the writer changes after picking it is just text (no mention is sent)', async () => {
    const { user, panel, box } = await open();
    await user.type(box, '@Jan');
    await user.click(await within(panel).findByRole('option', { name: /Jannat Ara/ }));
    expect(box).toHaveValue('@Jannat Ara ');
    // Remove the last letter of the name.
    await user.type(box, '{ArrowLeft}{Backspace}');
    expect(box).toHaveValue('@Jannat Ar ');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-000000000011', person(100, 'Me Myself'), '@Jannat Ar'));
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith(post().id, '@Jannat Ar', undefined));
  });

  it('a name typed by hand is not a mention (only a person picked from the list is)', async () => {
    const { user, panel, box } = await open();
    await user.type(box, 'Hello @Jannat Ara');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-000000000012', person(100, 'Me Myself'), 'Hello @Jannat Ara'));
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith(post().id, 'Hello @Jannat Ara', undefined));
  });

  it('typing before a picked name moves the mention with the text', async () => {
    const { user, panel, box } = await open();
    await user.type(box, '@Jan');
    await user.click(await within(panel).findByRole('option', { name: /Jannat Ara/ }));
    await user.keyboard('{Home}Oh! ');
    expect(box).toHaveValue('Oh! @Jannat Ara ');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-000000000013', person(100, 'Me Myself'), 'Oh! @Jannat Ara'));
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith(post().id, 'Oh! @Jannat Ara', undefined, [{ userId: JANNAT.id, start: 4, length: 11 }]));
  });

  it('says so when no one is found, and tells who can be mentioned', async () => {
    const { user, panel, box } = await open([], []);
    await user.type(box, '@zzz');
    expect(await within(panel).findByText('No one found. You can only mention people who can see this post.')).toBeInTheDocument();
    expect(within(panel).queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('an email address does not open the list and no request is made', async () => {
    const { user, box } = await open();
    await user.type(box, 'write to rafi@site.com');
    await new Promise((r) => setTimeout(r, 300));
    expect(postsApi.mentionSuggestions).not.toHaveBeenCalled();
  });

  it('allows five names in a comment, then says the limit', async () => {
    const six = [JANNAT, TANVIR, NUSRAT, IMRAN, MIM, SUMAIYA];
    const { user, panel, box } = await open([], six);
    for (let i = 0; i < 5; i += 1) {
      await user.type(box, '@');
      await user.click((await within(panel).findAllByRole('option'))[0]!);
    }
    expect(box).toHaveValue('@Jannat Ara @Tanvir Hasan @Nusrat Jahan @Imran Hossain @Mim Akter ');
    await user.type(box, '@');
    expect(await within(panel).findByText('You can mention up to 5 people in one comment.')).toBeInTheDocument();
    expect(within(panel).queryByRole('listbox')).not.toBeInTheDocument();

    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-000000000014', person(100, 'Me Myself'), 'x'));
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalled());
    const body = vi.mocked(postsApi.reply).mock.calls[0]!;
    expect(body[3]).toHaveLength(5);
  });

  it('a person who is already in the comment is not offered again', async () => {
    const { user, panel, box } = await open();
    await user.type(box, '@');
    await user.click((await within(panel).findAllByRole('option'))[0]!);
    await user.type(box, '@');
    const options = await within(panel).findAllByRole('option');
    expect(options.map((o) => o.textContent)).not.toContain('Jannat AraPorto');
    expect(options).toHaveLength(2);
  });

  it('two different people with the same name cannot be in one comment', async () => {
    const twin = person(20, 'Jannat Ara', 'Faro');
    const { user, panel, box } = await open([], [JANNAT, twin]);
    await user.type(box, '@');
    await user.click((await within(panel).findAllByRole('option'))[0]!);
    await user.type(box, '@');
    await user.click(await within(panel).findByRole('option', { name: /Faro/ }));
    expect(await within(panel).findByText(/You already mentioned someone called Jannat Ara/)).toBeInTheDocument();
    expect(box).toHaveValue('@Jannat Ara @');
  });

  it('does not open the list for a typed "@" when the box has lost focus', async () => {
    const { user, panel, box } = await open();
    await user.type(box, '@');
    await within(panel).findByRole('listbox');
    await user.tab();
    await waitFor(() => expect(within(panel).queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('a reply to a last-level reply starts with the name as a real mention, and typing before it keeps it', async () => {
    const a = reply('11111111-0000-4000-8000-0000000000a1', TANVIR, 'Top');
    const b = reply('11111111-0000-4000-8000-0000000000a2', NUSRAT, 'Middle', { parentId: a.id, depth: 1, createdAt: '2026-12-01T10:01:00.000Z' });
    const c = reply('11111111-0000-4000-8000-0000000000a3', IMRAN, 'Last level', { parentId: b.id, depth: 2, createdAt: '2026-12-01T10:02:00.000Z' });
    const { user, panel, box } = await open([a, b, c]);
    await user.click(within(panel).getByRole('button', { name: 'View 2 replies' }));
    await user.click(within(panel).getByRole('button', { name: 'View 1 reply' }));
    await user.click(within(panel).getByRole('button', { name: 'Reply to Imran Hossain' }));
    expect(box).toHaveValue('@Imran Hossain ');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-0000000000a4', person(100, 'Me Myself'), '@Imran Hossain ok', { parentId: c.id, depth: 2 }));
    await user.type(box, 'ok');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith(post().id, '@Imran Hossain ok', c.id, [{ userId: IMRAN.id, start: 0, length: '@Imran Hossain'.length }]));
  });

  it('answering your own last-level reply starts with your name but does not mention yourself', async () => {
    const me = person(100, 'Me Myself');
    const a = reply('11111111-0000-4000-8000-0000000000b1', TANVIR, 'Top');
    const b = reply('11111111-0000-4000-8000-0000000000b2', NUSRAT, 'Middle', { parentId: a.id, depth: 1, createdAt: '2026-12-01T10:01:00.000Z' });
    const c = reply('11111111-0000-4000-8000-0000000000b3', me, 'My own', { parentId: b.id, depth: 2, createdAt: '2026-12-01T10:02:00.000Z' });
    const { user, panel, box } = await open([a, b, c]);
    await user.click(within(panel).getByRole('button', { name: 'View 2 replies' }));
    await user.click(within(panel).getByRole('button', { name: 'View 1 reply' }));
    await user.click(within(panel).getByRole('button', { name: 'Reply to Me Myself' }));
    expect(box).toHaveValue('@Me Myself ');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('11111111-0000-4000-8000-0000000000b4', me, '@Me Myself again', { parentId: c.id, depth: 2 }));
    await user.type(box, 'again');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith(post().id, '@Me Myself again', c.id));
  });
});

describe('Comments: the list of people', () => {
  it('the people list only shows what the server returned (the server decides who can be mentioned)', async () => {
    const { user, panel, box } = await open([], [RAFI]);
    await user.type(box, '@');
    const options = await within(panel).findAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Rafi Ahmed');
  });
});
