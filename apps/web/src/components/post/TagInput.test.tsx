import type { TagInfo } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tagsApi } from '@/lib/api/endpoints';
import { loginAsMe, renderApp } from '@/test-utils';
import { TagInput } from './TagInput';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, tagsApi: { ...actual.tagsApi, suggest: vi.fn() } };
});

/** Real Bangla words, built from code points: ঘর (room), কাজ (work). */
const GHOR = String.fromCodePoint(0x998, 0x9b0);
const KAJ = String.fromCodePoint(0x995, 0x9be, 0x99c);

const starters = ['nif', 'aima', 'room', 'job', 'health', 'papers', 'language'].map((n) => ({ name: n, label: n, posts: 0 }));

beforeEach(() => {
  loginAsMe();
  vi.mocked(tagsApi.suggest)
    .mockReset()
    .mockImplementation(async (q) => ({ items: starters.filter((s) => s.name.startsWith(q.toLowerCase())) }));
});

/** The box with the state a screen would keep for it, and a place to read what was chosen. */
function Harness({ fromText = [], required = false, start = [] }: { fromText?: TagInfo[]; required?: boolean; start?: TagInfo[] }) {
  const [chosen, setChosen] = useState<TagInfo[]>(start);
  return (
    <>
      <TagInput chosen={chosen} onChange={setChosen} fromText={fromText} required={required} />
      <output data-testid="chosen">{chosen.map((c) => c.name).join(',')}</output>
    </>
  );
}

async function open(props: Parameters<typeof Harness>[0] = {}) {
  const user = userEvent.setup();
  await renderApp(<Harness {...props} />);
  const input = screen.getByRole('textbox', { name: 'Add a tag' });
  const chosen = () => screen.getByTestId('chosen').textContent;
  return { user, input, chosen };
}

describe('Tags box: typing', () => {
  it('adds a tag on Enter, as a green chip, and clears the box', async () => {
    const { user, input, chosen } = await open();
    await user.type(input, 'Room{Enter}');
    expect(chosen()).toBe('room');
    expect(screen.getByText('#Room')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('a space or a comma ends a word, and pasting "#room #job" adds both', async () => {
    const { user, input, chosen } = await open();
    await user.type(input, 'nif ');
    await user.type(input, 'aima,');
    expect(chosen()).toBe('nif,aima');
    await user.click(input);
    await user.paste('#room #job');
    expect(chosen()).toBe('nif,aima,room,job');
  });

  it('takes Bangla words as they are (no English keyboard needed)', async () => {
    const { user, input, chosen } = await open();
    await user.type(input, `${GHOR} ${KAJ} `);
    expect(chosen()).toBe(`${GHOR},${KAJ}`);
  });

  it('Enter never sends the form around the box', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const user = userEvent.setup();
    await renderApp(
      <form onSubmit={onSubmit}>
        <Harness />
      </form>,
    );
    await user.type(screen.getByRole('textbox', { name: 'Add a tag' }), 'room{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ['a ', 'A tag needs at least 2 letters.'],
    ['porn ', 'This word cannot be used as a tag.'],
    ['1234567 ', 'Do not write a long number in a tag. It can be a phone number.'],
    ['a@b.com ', 'Use only letters and numbers in a tag. No spaces or signs.'],
  ])('says why "%s" was not added, and keeps it in the box to fix', async (typed, message) => {
    const { user, input, chosen } = await open();
    await user.type(input, typed);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(chosen()).toBe('');
    expect(input).toHaveValue(typed.trim());
  });

  it('says so when the tag is already there, also when only the text has it', async () => {
    const { user, input, chosen } = await open({ fromText: [{ name: 'job', label: 'job' }] });
    await user.type(input, 'job ');
    expect(await screen.findByRole('alert')).toHaveTextContent('You already added this tag.');
    await user.clear(input);
    await user.type(input, 'room ROOM ');
    expect(chosen()).toBe('room');
  });
});

describe('Tags box: the limit of five', () => {
  it('counts the tags of the text too, and stops at five', async () => {
    const { user, input, chosen } = await open({ fromText: [{ name: 'job', label: 'job' }, { name: 'nif', label: 'nif' }] });
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
    await user.type(input, 'a1 b2 c3 d4 ');
    expect(chosen()).toBe('a1,b2,c3');
    expect(screen.getByText('5 of 5')).toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(input).toHaveAttribute('placeholder', 'You can add up to 5 tags');
    // No more suggestions once it is full.
    expect(screen.queryByRole('list', { name: 'Suggested tags' })).not.toBeInTheDocument();
  });

  it('a tag from the text has no remove button; a tag from the box has one, and removing it makes room', async () => {
    const { user, chosen } = await open({ start: [{ name: 'room', label: 'room' }], fromText: [{ name: 'job', label: 'job' }] });
    const list = screen.getByRole('list', { name: 'Tags of this post' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Remove tag room' }));
    expect(chosen()).toBe('');
    expect(screen.getByText('1 of 5')).toBeInTheDocument();
  });
});

describe('Tags box: suggestions', () => {
  it('shows the starter tags before anything is typed, and tapping one adds it', async () => {
    const { user, chosen } = await open();
    const list = await screen.findByRole('list', { name: 'Suggested tags' });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(['#nif', '#aima', '#room', '#job', '#health', '#papers', '#language']);
    await user.click(within(list).getByRole('button', { name: '#nif' }));
    expect(chosen()).toBe('nif');
    // A tag that is chosen is not offered again.
    expect(within(screen.getByRole('list', { name: 'Suggested tags' })).queryByRole('button', { name: '#nif' })).not.toBeInTheDocument();
  });

  it('narrows the suggestions to what is typed (one request after a short wait) and gives each tag its number of posts', async () => {
    vi.mocked(tagsApi.suggest).mockImplementation(async (q) => ({ items: q === '' ? starters : [{ name: 'room', label: 'Room', posts: 12 }] }));
    const { user, input } = await open();
    await user.type(input, 'ro');
    await waitFor(() => expect(tagsApi.suggest).toHaveBeenCalledWith('ro', expect.anything()));
    expect(await screen.findByRole('button', { name: '#Room, used in 12 posts' })).toBeInTheDocument();
    expect(vi.mocked(tagsApi.suggest).mock.calls.filter(([q]) => q === 'r')).toHaveLength(0); // the keys in between are not sent
  });

  it('does not ask the server about text that can never be a tag', async () => {
    const { user, input } = await open();
    await waitFor(() => expect(tagsApi.suggest).toHaveBeenCalledTimes(1));
    await user.type(input, 'a%b');
    await new Promise((r) => setTimeout(r, 350));
    expect(vi.mocked(tagsApi.suggest).mock.calls.map(([q]) => q).some((q) => q.includes('%'))).toBe(false);
  });
});

describe('Tags box: words on screen', () => {
  it('says the tags are needed for a question for help, and optional for a post', async () => {
    const view = await renderApp(<Harness required />);
    expect(screen.getByRole('heading', { name: 'Tags (add at least one)' })).toBeInTheDocument();
    view.unmount();
    await renderApp(<Harness />);
    expect(screen.getByRole('heading', { name: 'Tags (optional)' })).toBeInTheDocument();
  });
});
