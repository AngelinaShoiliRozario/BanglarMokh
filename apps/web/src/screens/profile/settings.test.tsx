import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { meApi } from '@/lib/api/endpoints';
import { useVideoPrefs } from '@/lib/video-prefs';
import { loginAsMe, renderApp } from '@/test-utils';
import { Settings } from './Settings';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, meApi: { ...actual.meApi, blocks: vi.fn() } };
});

beforeEach(() => {
  vi.mocked(meApi.blocks).mockReset().mockResolvedValue({ items: [] });
  useVideoPrefs.setState({ autoplay: 'wifi', soundOn: false });
  localStorage.clear();
  loginAsMe();
});
afterEach(() => localStorage.clear());

describe('Settings: videos', () => {
  it('lets the person choose Wi-Fi only, Always or Never, and remembers it on this phone', async () => {
    await renderApp(<Settings />);
    const group = screen.getByRole('group', { name: 'Play videos by themselves' });
    const wifi = within(group).getByRole('button', { name: 'Wi-Fi only' });
    const always = within(group).getByRole('button', { name: 'Always' });
    const never = within(group).getByRole('button', { name: 'Never' });
    expect(wifi).toHaveAttribute('aria-pressed', 'true'); // the safe choice for mobile data is the start
    expect(always).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(always);
    expect(always).toHaveAttribute('aria-pressed', 'true');
    expect(wifi).toHaveAttribute('aria-pressed', 'false');
    expect(useVideoPrefs.getState().autoplay).toBe('always');
    expect(localStorage.getItem('bm_autoplay')).toBe('always');

    await userEvent.click(never);
    expect(localStorage.getItem('bm_autoplay')).toBe('never');
  });

  it('every choice is at least 44px tall to tap', async () => {
    await renderApp(<Settings />);
    for (const name of ['Wi-Fi only', 'Always', 'Never']) expect(screen.getByRole('button', { name }).className).toContain('min-h-[46px]');
  });

  it('says in simple words when a video never starts by itself', async () => {
    await renderApp(<Settings />);
    expect(screen.getByText(/Data saver mode or the network is slow/)).toBeInTheDocument();
    expect(screen.getByText(/Some phones cannot tell if they are on Wi-Fi/)).toBeInTheDocument();
  });
});
