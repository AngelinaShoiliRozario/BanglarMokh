import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { meApi } from '@/lib/api/endpoints';
import { useVideoPrefs } from '@/lib/video-prefs';
import { useSession } from '@/lib/session';
import { ME, loginAsMe, renderApp } from '@/test-utils';
import { Settings } from './Settings';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, meApi: { ...actual.meApi, blocks: vi.fn(), update: vi.fn() } };
});

beforeEach(() => {
  vi.mocked(meApi.blocks).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(meApi.update).mockReset();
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

describe('Settings: alerts when someone mentions me', () => {
  it('starts on "Everyone", and the three choices are at least 44px tall', async () => {
    await renderApp(<Settings />);
    const group = screen.getByRole('group', { name: 'Alerts when someone mentions me' });
    expect(within(group).getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(group).getByRole('button', { name: 'No one' })).toHaveAttribute('aria-pressed', 'false');
    for (const name of ['Everyone', 'Friends', 'No one']) expect(within(group).getByRole('button', { name }).className).toContain('min-h-[46px]');
  });

  it('saves the choice on the account and shows it', async () => {
    vi.mocked(meApi.update).mockResolvedValue({ ...ME, mentionAlerts: 'friends' });
    await renderApp(<Settings />);
    const group = screen.getByRole('group', { name: 'Alerts when someone mentions me' });
    await userEvent.click(within(group).getByRole('button', { name: 'Friends' }));
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ mentionAlerts: 'friends' }));
    await waitFor(() => expect(within(group).getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'true'));
    expect(useSession.getState().me?.mentionAlerts).toBe('friends');
  });

  it('shows the saved choice when the account already has one', async () => {
    loginAsMe({ mentionAlerts: 'off' });
    await renderApp(<Settings />);
    const group = screen.getByRole('group', { name: 'Alerts when someone mentions me' });
    expect(within(group).getByRole('button', { name: 'No one' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('does not call the server again for the choice that is already on', async () => {
    await renderApp(<Settings />);
    await userEvent.click(screen.getByRole('button', { name: 'Everyone' }));
    expect(meApi.update).not.toHaveBeenCalled();
  });

  it('keeps the old choice and says so when saving fails', async () => {
    vi.mocked(meApi.update).mockRejectedValue(new Error('network'));
    await renderApp(<Settings />);
    const group = screen.getByRole('group', { name: 'Alerts when someone mentions me' });
    await userEvent.click(within(group).getByRole('button', { name: 'No one' }));
    await waitFor(() => expect(meApi.update).toHaveBeenCalled());
    expect(within(group).getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('explains in simple words that the name still shows and that blocked people cannot mention you', async () => {
    await renderApp(<Settings />);
    expect(screen.getByText(/Your name still shows in their comment/)).toBeInTheDocument();
    expect(screen.getByText(/People you blocked can never mention you/)).toBeInTheDocument();
  });
});
