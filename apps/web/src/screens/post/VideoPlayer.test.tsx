import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spyOnPlayback, videoPost } from '@/components/post/video-test-kit';
import { postsApi } from '@/lib/api/endpoints';
import { useVideoPrefs } from '@/lib/video-prefs';
import { loginAsMe, renderApp } from '@/test-utils';
import { VideoPlayer } from './VideoPlayer';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, postsApi: { ...actual.postsApi, get: vi.fn(), view: vi.fn(), replies: vi.fn(), reply: vi.fn(), like: vi.fn(), unlike: vi.fn() } };
});

let playback: ReturnType<typeof spyOnPlayback>;
beforeEach(() => {
  playback = spyOnPlayback();
  vi.mocked(postsApi.get).mockReset().mockResolvedValue(videoPost());
  vi.mocked(postsApi.view).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(postsApi.replies).mockReset().mockResolvedValue({ items: [] });
  useVideoPrefs.setState({ soundOn: false });
  loginAsMe();
});
afterEach(() => {
  playback.restore();
  vi.restoreAllMocks();
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

async function open() {
  const view = await renderApp(
    <Routes>
      <Route path="/video/:id" element={<VideoPlayer />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    '/video/post-0000001',
  );
  const video = await waitFor(() => {
    const el = view.container.querySelector('video');
    if (!el) throw new Error('the video is not there yet');
    return el;
  });
  return { ...view, video };
}

/** The phone has read the first bytes: it knows the length (12 seconds). */
function loaded(video: HTMLVideoElement, seconds = 12) {
  Object.defineProperty(video, 'duration', { configurable: true, value: seconds });
  act(() => {
    fireEvent.loadedMetadata(video);
  });
}

describe('the full-screen video player', () => {
  it('opens the video with a thin line, a sound button and a menu, and has no slider row and no big Play button', async () => {
    const { container } = await open();
    expect(container.querySelector('input[type="range"]')).toBeNull();
    expect(screen.getByRole('slider', { name: 'Video position' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn sound on' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post options' })).toBeInTheDocument();
    // The old row had a 44px play button and two time labels. Neither is there now.
    expect(screen.queryByText('0:00')).not.toBeInTheDocument();
    // Only the whole video is a button (tap to pause or play). There is one such button, and it is not a 76px sign.
    const toggles = screen.getAllByRole('button', { name: /play video|pause video|play again/i });
    expect(toggles).toHaveLength(1);
  });

  it('starts at once without sound (the person opened it on purpose), and counts one view', async () => {
    const { video } = await open();
    loaded(video);
    expect(playback.plays).toHaveBeenCalledTimes(1);
    expect(video.muted).toBe(true);
    await waitFor(() => expect(postsApi.view).toHaveBeenCalledTimes(1));
    // A second play (after a pause) is not a second view.
    await userEvent.click(screen.getByRole('button', { name: 'Pause video' }));
    await userEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(postsApi.view).toHaveBeenCalledTimes(1);
  });

  it('plays with sound when the person already turned sound on for the feed', async () => {
    useVideoPrefs.setState({ soundOn: true });
    const { video } = await open();
    loaded(video);
    expect(video.muted).toBe(false);
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
  });

  it('a tap on the video pauses it, and a second tap plays it', async () => {
    const { video } = await open();
    loaded(video);
    expect(playback.playing.has(video)).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Pause video' }));
    expect(playback.playing.has(video)).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(playback.playing.has(video)).toBe(true);
  });

  it('stops at the end and shows a replay sign (no loop); a tap plays it again from the start', async () => {
    const { video } = await open();
    loaded(video);
    expect(video.loop).toBe(false);
    video.currentTime = 12;
    playback.finish(video);
    const replay = await screen.findByRole('button', { name: 'Play again' });
    expect(playback.playing.size).toBe(0);
    await userEvent.click(replay);
    expect(video.currentTime).toBe(0);
    expect(playback.playing.has(video)).toBe(true);
  });

  it('the sound button turns sound on for this video and the next ones, and back', async () => {
    const { video } = await open();
    loaded(video);
    await userEvent.click(screen.getByRole('button', { name: 'Turn sound on' }));
    expect(video.muted).toBe(false);
    expect(useVideoPrefs.getState().soundOn).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(video.muted).toBe(true);
    expect(useVideoPrefs.getState().soundOn).toBe(false);
  });

  it('if the browser refuses sound, the video plays without sound and the sound button still works', async () => {
    useVideoPrefs.setState({ soundOn: true });
    playback.plays.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })));
    const { video } = await open();
    loaded(video);
    await act(async () => {});
    expect(video.muted).toBe(true);
    expect(playback.playing.has(video)).toBe(true);
    expect(screen.getByRole('button', { name: 'Turn sound on' })).toBeInTheDocument(); // it shows what the video really does
    await userEvent.click(screen.getByRole('button', { name: 'Turn sound on' })); // a tap is allowed to turn sound on
    expect(video.muted).toBe(false);
  });

  it('a finger on the thin line moves the video, pauses it while dragging, and plays it again after', async () => {
    const { video } = await open();
    loaded(video);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 24, width: 200, height: 24, x: 0, y: 0, toJSON: () => ({}) });
    const line = screen.getByRole('slider', { name: 'Video position' });
    fireEvent.pointerDown(line, { clientX: 100, pointerId: 1, pointerType: 'touch' });
    expect(video.currentTime).toBe(6); // half of 12 seconds
    expect(playback.playing.has(video)).toBe(false);
    expect(screen.getByText('0:06 / 0:12')).toBeInTheDocument(); // the time shows only now
    fireEvent.pointerMove(line, { clientX: 150, pointerId: 1, pointerType: 'touch' });
    expect(video.currentTime).toBe(9);
    fireEvent.pointerUp(line, { pointerId: 1, pointerType: 'touch' });
    expect(playback.playing.has(video)).toBe(true);
    expect(screen.queryByText(/ \/ /)).not.toBeInTheDocument();
  });

  it('a video that was paused stays paused after the finger leaves the line', async () => {
    const { video } = await open();
    loaded(video);
    await userEvent.click(screen.getByRole('button', { name: 'Pause video' }));
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 24, width: 200, height: 24, x: 0, y: 0, toJSON: () => ({}) });
    const line = screen.getByRole('slider', { name: 'Video position' });
    fireEvent.pointerDown(line, { clientX: 50, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerUp(line, { pointerId: 1, pointerType: 'touch' });
    expect(playback.playing.has(video)).toBe(false);
  });

  it('the three-dot menu has Report for somebody else\'s video, and Report opens the report screen', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Post options' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Report this post' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/report?type=post&id=post-0000001');
  });

  it('the three-dot menu has Delete for my own video, and no Report', async () => {
    vi.mocked(postsApi.get).mockResolvedValue(videoPost({ author: { id: 'me-0000001', name: 'Rafi Ahmed', avatarUrl: null, city: 'Lisbon' } }));
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Post options' }));
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Report this post' })).not.toBeInTheDocument();
  });

  it('a post without a video says so instead of showing a player', async () => {
    vi.mocked(postsApi.get).mockResolvedValue(videoPost({ media: [] }));
    await renderApp(<Routes><Route path="/video/:id" element={<VideoPlayer />} /></Routes>, '/video/post-0000001');
    expect(await screen.findByText('This post has no video.')).toBeInTheDocument();
  });

  it('a video whose address is not one of our own uploads is never played (security)', async () => {
    vi.mocked(postsApi.get).mockResolvedValue(videoPost({}, { url: 'https://evil.test/x.mp4' }));
    const view = await renderApp(<Routes><Route path="/video/:id" element={<VideoPlayer />} /></Routes>, '/video/post-0000001');
    await screen.findByRole('slider', { name: 'Video position' });
    expect(view.container.querySelector('video')).toBeNull();
  });
});
