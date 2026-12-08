import type { StoryRailItem } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storiesApi } from '@/lib/api/endpoints';
import { paths } from '@/lib/paths';
import { ME, loginAsMe, renderApp } from '@/test-utils';
import { StoryRail } from './StoryRail';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, storiesApi: { ...actual.storiesApi, rail: vi.fn() } };
});

const file = (n: number) => `/uploads/${String(n).padStart(32, 'a')}.webp`;

function item(id: string, name: string, over: Partial<StoryRailItem> = {}): StoryRailItem {
  return {
    author: { id, name, avatarUrl: null, city: 'Lisbon' },
    count: 1,
    hasUnseen: true,
    latestAt: '2026-12-08T09:00:00.000Z',
    preview: { mediaUrl: file(1), bgColor: null, caption: '' },
    ...over,
  };
}

async function show(items: StoryRailItem[]) {
  vi.mocked(storiesApi.rail).mockResolvedValue({ items });
  loginAsMe();
  const view = await renderApp(<StoryRail />);
  await waitFor(() => expect(view.client.getQueryState(['stories', 'rail'])?.status).toBe('success'));
  return view;
}

const row = () => within(screen.getByRole('region', { name: 'Stories' })).getAllByRole('link');

beforeEach(() => {
  vi.mocked(storiesApi.rail).mockReset();
});

describe('Story cards on Home', () => {
  it('starts with a "Create story" card that opens the new-story screen', async () => {
    await show([]);
    const create = screen.getByRole('link', { name: 'Create story' });
    expect(create).toHaveAttribute('href', paths.newStory);
    expect(row()[0]).toBe(create);
  });

  it('shows your own story right after it, then the others, in the order the server sends them', async () => {
    await show([item('person-0002', 'Sumaiya Akter'), item(ME.id, ME.name), item('person-0003', 'Tanvir Hasan')]);
    expect(row().map((a) => a.getAttribute('href'))).toEqual([paths.newStory, paths.stories(ME.id), paths.stories('person-0002'), paths.stories('person-0003')]);
    expect(screen.getByRole('link', { name: 'Your story' })).toHaveAttribute('href', paths.stories(ME.id));
  });

  it('writes the first name at the bottom of a card, and the full name in the spoken label', async () => {
    await show([item('person-0002', 'Sumaiya Akter', { hasUnseen: false })]);
    const card = screen.getByRole('link', { name: 'Sumaiya Akter, story' });
    expect(card).toHaveTextContent('Sumaiya');
    expect(card).not.toHaveTextContent('Akter');
  });

  it('says "new story" in words when you have not watched it yet, and draws the green ring only then', async () => {
    await show([item('person-0002', 'Sumaiya Akter', { hasUnseen: true }), item('person-0003', 'Tanvir Hasan', { hasUnseen: false })]);
    const fresh = screen.getByRole('link', { name: 'Sumaiya Akter, new story' });
    const seen = screen.getByRole('link', { name: 'Tanvir Hasan, story' });
    expect(fresh.querySelector('.ring-online')).not.toBeNull();
    expect(seen.querySelector('.ring-online')).toBeNull();
  });

  it('is a tall card, 100 by 160 px (a phone shows about three and a half)', async () => {
    await show([item('person-0002', 'Sumaiya Akter')]);
    for (const name of ['Create story', 'Sumaiya Akter, new story']) {
      const card = screen.getByRole('link', { name });
      expect(card).toHaveClass('h-40', 'w-[100px]', 'rounded-xl');
    }
  });

  it('loads the picture of a story lazily, from our own upload address only', async () => {
    await show([item('person-0002', 'Sumaiya Akter', { preview: { mediaUrl: file(7), bgColor: null, caption: 'Eid' } })]);
    const img = screen.getByRole('link', { name: 'Sumaiya Akter, new story' }).querySelector('img[loading="lazy"]');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toContain(file(7));
    expect(img).toHaveAttribute('decoding', 'async');
  });

  it('never draws a picture from another website, even if the server (or a bad row) says so', async () => {
    await show([item('person-0002', 'Sumaiya Akter', { preview: { mediaUrl: 'https://evil.example/pixel.png', bgColor: 'green', caption: 'hello' } })]);
    const card = screen.getByRole('link', { name: 'Sumaiya Akter, new story' });
    expect(card.querySelector('img[src*="evil.example"]')).toBeNull();
    // Only the little round photo of the person may be a picture here, and this person has none.
    expect(card.querySelectorAll('img')).toHaveLength(0);
  });

  it('shows a story made of colour and words as its colour with the first words, as plain text', async () => {
    await show([item('person-0002', 'Sumaiya Akter', { preview: { mediaUrl: null, bgColor: 'coral', caption: '<b>Eid</b> Mubarak <img src=x onerror=alert(1)>' } })]);
    const card = screen.getByRole('link', { name: 'Sumaiya Akter, new story' });
    expect(card.querySelector('.bg-accent-dark')).not.toBeNull();
    // The words are text, never markup.
    expect(card.querySelector('b')).toBeNull();
    expect(card.querySelector('img')).toBeNull();
    expect(card.textContent).toContain('<b>Eid</b> Mubarak');
  });

  it('shows grey placeholder cards while the row loads, and none afterwards', async () => {
    vi.mocked(storiesApi.rail).mockReturnValue(new Promise(() => {}));
    loginAsMe();
    const { container } = await renderApp(<StoryRail />);
    expect(container.querySelectorAll('li[aria-hidden="true"] .animate-pulse')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Create story' })).toBeInTheDocument();
  });

  it('keeps the Create story card when the stories cannot be loaded, with no placeholders left', async () => {
    vi.mocked(storiesApi.rail).mockRejectedValue(new Error('offline'));
    loginAsMe();
    const view = await renderApp(<StoryRail />);
    await waitFor(() => expect(view.client.getQueryState(['stories', 'rail'])?.status).toBe('error'));
    expect(screen.getByRole('link', { name: 'Create story' })).toBeInTheDocument();
    expect(view.container.querySelectorAll('.animate-pulse')).toHaveLength(0);
  });

  it('shows nothing when nobody is logged in', async () => {
    vi.mocked(storiesApi.rail).mockResolvedValue({ items: [] });
    const { useSession } = await import('@/lib/session');
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    const { container } = await renderApp(<StoryRail />);
    expect(container).toBeEmptyDOMElement();
  });
});
