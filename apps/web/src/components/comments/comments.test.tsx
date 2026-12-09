import type { Post, Reply } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postsApi } from '@/lib/api/endpoints';
import { loginAsMe, renderApp } from '@/test-utils';
import { CommentsSheet } from './CommentsSheet';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, postsApi: { ...actual.postsApi, replies: vi.fn(), reply: vi.fn(), helpful: vi.fn(), unhelpful: vi.fn(), markSolution: vi.fn() } };
});

const person = (id: string, name: string) => ({ id, name, avatarUrl: null, city: 'Lisbon' });
const ANIKA = person('person-0001', 'Anika Rahman');
const TANVIR = person('person-0002', 'Tanvir Hasan');
const NUSRAT = person('person-0003', 'Nusrat Jahan');
const IMRAN = person('person-0004', 'Imran Hossain');
const MIM = person('person-0005', 'Mim Akter');

function post(over: Partial<Post> = {}): Post {
  return {
    id: 'post-0000001',
    kind: 'post',
    text: 'The text of the post',
    topic: null,
    tags: [],
    audience: 'public',
    group: null,
    city: 'Lisbon',
    author: person('person-0009', 'Sumaiya Akter'),
    media: [],
    likeCount: 0,
    replyCount: 5,
    shareCount: 0,
    viewCount: 0,
    solved: false,
    solution: null,
    viewer: { liked: false, saved: false, following: false },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

let clock = 0;
function reply(id: string, author: Reply['author'], text: string, parentId: string | null, depth: number, over: Partial<Reply> = {}): Reply {
  clock += 1;
  return {
    id,
    postId: 'post-0000001',
    author,
    text,
    mentions: [],
    helpfulCount: 0,
    viewerHelpful: false,
    isSolution: false,
    parentId,
    depth,
    createdAt: `2026-12-01T10:${String(clock).padStart(2, '0')}:00.000Z`,
    ...over,
  };
}

/**
 *   A  Where do I book AIMA?
 *     B  Use the portal
 *       C  The portal is down
 *     D  Try the office
 *   E  Another comment
 */
function thread(): Reply[] {
  clock = 0;
  return [
    reply('reply-A', ANIKA, 'Where do I book AIMA?', null, 0),
    reply('reply-B', TANVIR, 'Use the portal', 'reply-A', 1),
    reply('reply-C', NUSRAT, 'The portal is down', 'reply-B', 2),
    reply('reply-D', IMRAN, 'Try the office', 'reply-A', 1),
    reply('reply-E', MIM, 'Another comment', null, 0),
  ];
}

async function open(p: Post = post(), items: Reply[] = thread()) {
  vi.mocked(postsApi.replies).mockResolvedValue({ items });
  const user = userEvent.setup();
  await renderApp(<CommentsSheet post={p} onClose={() => {}} />);
  const panel = await screen.findByRole('dialog', { name: 'Comments' });
  await within(panel).findByRole('list');
  return { user, panel };
}

beforeEach(() => {
  for (const fn of [postsApi.replies, postsApi.reply, postsApi.helpful, postsApi.unhelpful, postsApi.markSolution]) vi.mocked(fn).mockReset();
  loginAsMe();
});

describe('Comments: branches (replies under comments)', () => {
  it('shows the comments written under the post, and hides their replies behind "View N replies"', async () => {
    const { panel } = await open();
    expect(within(panel).getByText('Where do I book AIMA?')).toBeInTheDocument();
    expect(within(panel).getByText('Another comment')).toBeInTheDocument();
    expect(within(panel).queryByText('Use the portal')).not.toBeInTheDocument();
    // Under A hang B, C and D: three replies in all, however deep.
    expect(within(panel).getByRole('button', { name: 'View 3 replies' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(panel).queryByRole('button', { name: /View \d+ repl/ })).toBeTruthy();
  });

  it('"View 3 replies" opens the branch one level at a time, and "Hide replies" closes it again', async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole('button', { name: 'View 3 replies' }));
    expect(within(panel).getByText('Use the portal')).toBeInTheDocument();
    expect(within(panel).getByText('Try the office')).toBeInTheDocument();
    // The reply to the reply is still folded away.
    expect(within(panel).queryByText('The portal is down')).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'View 1 reply' }));
    expect(within(panel).getByText('The portal is down')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Hide replies' }));
    expect(within(panel).queryByText('Use the portal')).not.toBeInTheDocument();
    expect(within(panel).queryByText('The portal is down')).not.toBeInTheDocument();
  });

  it('replying to a comment sends the id of that comment, and the new reply appears under it', async () => {
    const { user, panel } = await open();
    vi.mocked(postsApi.reply).mockResolvedValue(reply('reply-F', person('me-0000001', 'Rafi Ahmed'), 'Thanks, it worked', 'reply-D', 1));
    await user.click(within(panel).getByRole('button', { name: 'View 3 replies' }));
    await user.click(within(panel).getByRole('button', { name: 'Reply to Imran Hossain' }));

    expect(within(panel).getByText('Replying to Imran Hossain')).toBeInTheDocument();
    const box = within(panel).getByRole('combobox', { name: 'Write a comment' });
    expect(box).toHaveAttribute('placeholder', 'Reply to Imran Hossain...');
    expect(box).toHaveFocus();

    await user.type(box, 'Thanks, it worked');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith('post-0000001', 'Thanks, it worked', 'reply-D'));
    expect(await within(panel).findByText('Thanks, it worked')).toBeInTheDocument();
    // The bar goes back to a normal comment.
    expect(within(panel).queryByText(/Replying to/)).not.toBeInTheDocument();
    expect(box).toHaveValue('');
  });

  it('a reply to a folded comment opens the branch so the person sees what they wrote', async () => {
    const { user, panel } = await open();
    vi.mocked(postsApi.reply).mockResolvedValue(reply('reply-G', person('me-0000001', 'Rafi Ahmed'), 'I had the same problem', 'reply-A', 1));
    expect(within(panel).queryByText('Use the portal')).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Reply to Anika Rahman' }));
    await user.type(within(panel).getByRole('combobox', { name: 'Write a comment' }), 'I had the same problem');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    expect(await within(panel).findByText('I had the same problem')).toBeInTheDocument();
    expect(within(panel).getByText('Use the portal')).toBeInTheDocument();
  });

  it('a reply to a last-level reply starts with "@Name " and still points at that reply', async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole('button', { name: 'View 3 replies' }));
    await user.click(within(panel).getByRole('button', { name: 'View 1 reply' }));
    await user.click(within(panel).getByRole('button', { name: 'Reply to Nusrat Jahan' }));
    const box = within(panel).getByRole('combobox', { name: 'Write a comment' });
    expect(box).toHaveValue('@Nusrat Jahan ');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('reply-H', person('me-0000001', 'Rafi Ahmed'), '@Nusrat Jahan same here', 'reply-C', 2));
    await user.type(box, 'same here');
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    // The "@Nusrat Jahan " at the start is a real mention: Nusrat gets an alert like with any other mention.
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith('post-0000001', '@Nusrat Jahan same here', 'reply-C', [{ userId: 'person-0003', start: 0, length: '@Nusrat Jahan'.length }]));
  });

  it('"Cancel reply" goes back to a comment on the post, and keeps what was typed', async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole('button', { name: 'Reply to Mim Akter' }));
    const box = within(panel).getByRole('combobox', { name: 'Write a comment' });
    await user.type(box, 'half a thought');
    await user.click(within(panel).getByRole('button', { name: 'Cancel reply' }));
    expect(within(panel).queryByText(/Replying to/)).not.toBeInTheDocument();
    expect(box).toHaveValue('half a thought');
    vi.mocked(postsApi.reply).mockResolvedValue(reply('reply-I', person('me-0000001', 'Rafi Ahmed'), 'half a thought', null, 0));
    await user.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(postsApi.reply).toHaveBeenCalledWith('post-0000001', 'half a thought', undefined));
  });

  it('an empty or blank comment cannot be sent', async () => {
    const { user, panel } = await open();
    const send = within(panel).getByRole('button', { name: 'Send reply' });
    expect(send).toBeDisabled();
    await user.type(within(panel).getByRole('combobox', { name: 'Write a comment' }), '   ');
    expect(send).toBeDisabled();
  });

  it('the text of a comment is drawn as plain text, never as markup (security)', async () => {
    const evil = reply('reply-X', ANIKA, '<img src=x onerror=alert(1)> <b>bold</b>', null, 0);
    const { panel } = await open(post(), [evil]);
    expect(within(panel).getByText('<img src=x onerror=alert(1)> <b>bold</b>')).toBeInTheDocument();
    expect(panel.querySelector('b')).toBeNull();
    expect(panel.querySelector('img[src="x"]')).toBeNull();
  });
});

describe('Comments: answers to a question', () => {
  const question = () => post({ kind: 'help', topic: 'papers', author: person('me-0000001', 'Rafi Ahmed') });

  it('the asker can mark an answer as the solution, but not a reply under an answer', async () => {
    const { user, panel } = await open(question());
    // One "Mark as solution" for each top-level answer (A and E); none for the replies.
    expect(within(panel).getAllByRole('button', { name: 'Mark as solution' })).toHaveLength(2);
    await user.click(within(panel).getByRole('button', { name: 'View 3 replies' }));
    expect(within(panel).getAllByRole('button', { name: 'Mark as solution' })).toHaveLength(2);
  });

  it('marking asks first, and sends the id of the answer', async () => {
    const { user, panel } = await open(question());
    vi.mocked(postsApi.markSolution).mockResolvedValue({ ok: true });
    await user.click(within(panel).getAllByRole('button', { name: 'Mark as solution' })[1]!);
    const confirm = await screen.findByRole('dialog', { name: 'Mark as solution?' });
    expect(confirm).toHaveTextContent('Mim Akter');
    await user.click(within(confirm).getByRole('button', { name: 'Yes, mark it' }));
    await waitFor(() => expect(postsApi.markSolution).toHaveBeenCalledWith('post-0000001', 'reply-E'));
  });

  it('other people see no "Mark as solution"', async () => {
    const { panel } = await open(post({ kind: 'help', topic: 'papers' }));
    expect(within(panel).queryByRole('button', { name: 'Mark as solution' })).not.toBeInTheDocument();
  });

  it('Escape closes only the "Are you sure?" sheet, not the comments under it', async () => {
    const { user, panel } = await open(question());
    await user.click(within(panel).getAllByRole('button', { name: 'Mark as solution' })[0]!);
    await screen.findByRole('dialog', { name: 'Mark as solution?' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mark as solution?' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Comments' })).toBeInTheDocument();
  });
});

describe('Comments: Helpful', () => {
  it('the Helpful button of a comment toggles and shows the count', async () => {
    const { user, panel } = await open();
    vi.mocked(postsApi.helpful).mockResolvedValue({ helpful: true, helpfulCount: 1 });
    const first = within(panel).getAllByRole('button', { name: 'Helpful' })[0]!;
    await user.click(first);
    await waitFor(() => expect(postsApi.helpful).toHaveBeenCalledWith('reply-A'));
    expect(await within(panel).findByRole('img', { name: '1 Helpful' })).toBeInTheDocument();
  });
});
