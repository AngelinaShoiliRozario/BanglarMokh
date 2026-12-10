import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arena } from '@/lib/video-arena';
import { useVideoPrefs } from '@/lib/video-prefs';
import { renderApp } from '@/test-utils';
import { FeedVideo } from './FeedVideo';
import { FakeObserver, installObserver, setConnection, spyOnPlayback, videoFile } from './video-test-kit';

const view = (over: Partial<{ width: number | null; height: number | null; durationSec: number | null }> = {}) => ({ src: videoFile(1), width: 720, height: 1280, durationSec: 12, ...over });

let playback: ReturnType<typeof spyOnPlayback>;
beforeEach(() => {
  installObserver();
  playback = spyOnPlayback();
  setConnection({ type: 'wifi', effectiveType: '4g' });
  useVideoPrefs.setState({ autoplay: 'wifi', soundOn: false });
});
afterEach(() => {
  playback.restore();
  arena.reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setConnection(undefined);
});

/** The shape of a box as a number (the browser may write 0.8 as "0.8 / 1"). */
const shape = (el: HTMLElement) => {
  const [a, b] = el.style.aspectRatio.split('/').map(Number);
  return a! / (b ?? 1);
};

/** The box, the <video> and the observers of one FeedVideo. */
async function draw(postId = 'post-0000001', props: Partial<Parameters<typeof FeedVideo>[0]> = {}) {
  const result = await renderApp(<FeedVideo postId={postId} video={view()} {...props} />);
  const box = result.container.firstElementChild as HTMLElement;
  return { ...result, box, video: () => box.querySelector('video') as HTMLVideoElement | null };
}

describe('FeedVideo: the box', () => {
  it('a phone video (9:16) gets a tall 4:5 box, and the box exists before the video loads', async () => {
    const { box, video } = await draw();
    expect(shape(box)).toBeCloseTo(0.8, 5);
    expect(video()).toBeNull(); // far from the screen: no address yet, so the phone loads nothing
  });

  it('a wide video and a square video keep their shape', async () => {
    const wide = await draw('post-wide', { video: view({ width: 1920, height: 1080 }) });
    expect(shape(wide.box)).toBeCloseTo(16 / 9, 4);
    wide.unmount();
    const square = await draw('post-square', { video: view({ width: 500, height: 500 }) });
    expect(shape(square.box)).toBe(1);
  });

  it('asks for the first bytes only when the box is near the screen', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0, { near: true });
    expect(video()).not.toBeNull();
    expect(video()?.getAttribute('src')).toBe(`${videoFile(1)}#t=0.1`);
    expect(video()?.getAttribute('preload')).toBe('metadata');
    expect(playback.plays).not.toHaveBeenCalled();
  });

  it('an old video without a size: the phone reads the size once and redraws the box', async () => {
    const { box, video } = await draw('post-old', { video: view({ width: null, height: null }) });
    expect(shape(box)).toBeCloseTo(0.8, 5);
    FakeObserver.show(box, 0, { near: true });
    const el = video()!;
    Object.defineProperty(el, 'videoWidth', { value: 1920 });
    Object.defineProperty(el, 'videoHeight', { value: 1080 });
    fireEvent.loadedMetadata(el);
    expect(shape(box)).toBeCloseTo(16 / 9, 4);
  });

  it('a tap on the video opens the full-screen player', async () => {
    await draw('post-abc');
    expect(screen.getByRole('link', { name: 'Open video, 0:12' })).toHaveAttribute('href', '/video/post-abc');
  });

  it('shows the length of the video', async () => {
    await draw();
    expect(screen.getByText('0:12')).toBeInTheDocument();
  });
});

describe('FeedVideo: plays by itself', () => {
  it('starts without sound when 60% of the box is on screen, and not before', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0.5);
    expect(playback.plays).not.toHaveBeenCalled();
    FakeObserver.show(box, 0.6);
    expect(playback.plays).toHaveBeenCalledTimes(1);
    expect(video()!.muted).toBe(true);
    expect(playback.playing.has(video()!)).toBe(true);
  });

  it('a video that is picked a moment before it is drawn starts as soon as it is drawn (a quick scroll from far away)', async () => {
    const { box, video } = await draw();
    // The box jumps from far away to the middle of the screen. The browser tells the observers one after the other and the screen is
    // redrawn in between, so the arena picks this video while its <video> does not exist yet ...
    FakeObserver.show(box, 1, { only: 'watch' });
    expect(video()).toBeNull();
    expect(playback.plays).not.toHaveBeenCalled();
    // ... and then the <video> is drawn. It must start by itself, not wait for a tap.
    FakeObserver.show(box, 1, { only: 'preload', near: true });
    expect(video()).not.toBeNull();
    expect(playback.plays).toHaveBeenCalledTimes(1);
    expect(playback.playing.has(video()!)).toBe(true);
    expect(video()!.muted).toBe(true);
  });

  it('stops when the box leaves the screen', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0.9);
    expect(playback.playing.has(video()!)).toBe(true);
    FakeObserver.show(box, 0.1);
    expect(playback.playing.size).toBe(0);
  });

  it('only one video plays at a time', async () => {
    const a = await draw('post-a');
    const b = await draw('post-b');
    FakeObserver.show(a.box, 0.7);
    expect([...playback.playing]).toEqual([a.video()]);
    FakeObserver.show(b.box, 1, { top: 450 });
    expect([...playback.playing]).toEqual([b.video()]); // b is a lot more visible, so a stops
    FakeObserver.show(b.box, 0.3, { top: 450 });
    FakeObserver.show(a.box, 0.9);
    expect([...playback.playing]).toEqual([a.video()]);
  });

  it('does not play when the tab is hidden, and goes on when it is back', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0.9);
    expect(playback.playing.has(video()!)).toBe(true);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(playback.playing.size).toBe(0);
    hidden.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(playback.playing.has(video()!)).toBe(true);
  });

  it('stops at the end, shows "Play again", and does not loop', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0.9);
    expect(screen.queryByRole('button', { name: 'Play video' })).not.toBeInTheDocument(); // it is playing: no Play sign
    playback.finish(video()!);
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
    expect(video()!.loop).toBe(false);
    FakeObserver.show(box, 0.95); // still on screen: it does not start again by itself
    expect(playback.plays).toHaveBeenCalledTimes(1);
    expect(playback.playing.size).toBe(0);
  });

  it('"Play again" starts from the beginning, with a tap', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0.9);
    video()!.currentTime = 11;
    playback.finish(video()!);
    await userEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(video()!.currentTime).toBe(0);
    expect(playback.plays).toHaveBeenCalledTimes(2);
    expect(playback.playing.has(video()!)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Play again' })).not.toBeInTheDocument();
  });

  it('after the person scrolls away and comes back, a finished video plays again from the start', async () => {
    const { box, video } = await draw();
    FakeObserver.show(box, 0.9);
    video()!.currentTime = 11;
    playback.finish(video()!);
    Object.defineProperty(video()!, 'ended', { configurable: true, value: false }); // setting the time back clears "ended", like in a browser
    FakeObserver.show(box, 0.1); // away
    expect(video()!.currentTime).toBe(0);
    FakeObserver.show(box, 0.8); // back
    expect(playback.plays).toHaveBeenCalledTimes(2);
    expect(playback.playing.has(video()!)).toBe(true);
  });

  it('if the browser refuses sound, it plays without sound instead of showing an error', async () => {
    useVideoPrefs.setState({ soundOn: true });
    const refuse = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    playback.plays.mockImplementationOnce(() => Promise.reject(refuse));
    const { box, video } = await draw();
    FakeObserver.show(box, 0.9);
    await act(async () => {});
    expect(playback.plays).toHaveBeenCalledTimes(2);
    expect(video()!.muted).toBe(true);
    expect(screen.queryByRole('button', { name: 'Play video' })).not.toBeInTheDocument();
  });

  it('if the browser refuses even without sound, it waits for a tap (the Play button)', async () => {
    const refuse = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    playback.plays.mockImplementation(() => Promise.reject(refuse));
    const { box } = await draw();
    FakeObserver.show(box, 0.9);
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Play video' })).toBeInTheDocument();
    expect(arena.active()).toBeNull(); // it gave its place to the next video
  });

  it('a pause that interrupts play() is not an error', async () => {
    playback.plays.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' })));
    const { box } = await draw();
    FakeObserver.show(box, 0.9);
    await act(async () => {});
    expect(playback.plays).toHaveBeenCalledTimes(1);
  });
});

describe('FeedVideo: the sound button', () => {
  it('one tap turns sound on, and it stays on for the next videos', async () => {
    const a = await draw('post-a');
    const b = await draw('post-b');
    FakeObserver.show(a.box, 0, { near: true });
    FakeObserver.show(b.box, 0, { near: true });
    const [soundA] = screen.getAllByRole('button', { name: 'Turn sound on' });
    await userEvent.click(soundA!);
    expect(useVideoPrefs.getState().soundOn).toBe(true);
    expect(a.video()!.muted).toBe(false);
    expect(b.video()!.muted).toBe(false); // the next video is not muted either
    expect(screen.getAllByRole('button', { name: 'Mute' })).toHaveLength(2);
    await userEvent.click(screen.getAllByRole('button', { name: 'Mute' })[0]!);
    expect(useVideoPrefs.getState().soundOn).toBe(false);
    expect(a.video()!.muted).toBe(true);
  });

  it('keeps a 44px tap area', async () => {
    await draw();
    expect(screen.getByRole('button', { name: 'Turn sound on' }).className).toMatch(/h-11 w-11/);
  });
});

describe('FeedVideo: when it must not start by itself', () => {
  it('Data saver mode: a Play button instead, even when the person chose "Always"', async () => {
    useVideoPrefs.setState({ autoplay: 'always' });
    setConnection({ type: 'wifi', effectiveType: '4g', saveData: true });
    const { box } = await draw();
    FakeObserver.show(box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Play video' })).toBeInTheDocument();
  });

  it('a slow network: a Play button instead', async () => {
    setConnection({ type: 'wifi', effectiveType: '2g' });
    const { box } = await draw();
    FakeObserver.show(box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
  });

  it('"Never": a Play button instead', async () => {
    useVideoPrefs.setState({ autoplay: 'never' });
    const { box } = await draw();
    FakeObserver.show(box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
  });

  it('"Wi-Fi only" on mobile data, or on a phone that cannot tell: a Play button instead', async () => {
    setConnection({ type: 'cellular', effectiveType: '4g' });
    const mobile = await draw('post-m');
    FakeObserver.show(mobile.box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
    mobile.unmount();
    setConnection(undefined);
    const unknown = await draw('post-u');
    FakeObserver.show(unknown.box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
  });

  it('a tap on Play plays it in place, and it then counts as the one that plays', async () => {
    useVideoPrefs.setState({ autoplay: 'never' });
    const a = await draw('post-a');
    FakeObserver.show(a.box, 0.8);
    await userEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(playback.playing.has(a.video()!)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Play video' })).not.toBeInTheDocument();
  });

  it('a person who asked for less movement gets a Play button on "Wi-Fi only"', async () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const { box } = await draw();
    FakeObserver.show(box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
  });
});

describe('FeedVideo: the thin line and the preview', () => {
  it('shows a thin 3px line while it plays, and nothing before', async () => {
    const { box, video, container } = await draw();
    expect(container.querySelector('[aria-hidden="true"].h-\\[3px\\]')).toBeNull();
    FakeObserver.show(box, 0.9);
    video()!.currentTime = 3;
    fireEvent.timeUpdate(video()!);
    const line = container.querySelector('.h-\\[3px\\]') as HTMLElement;
    expect(line).not.toBeNull();
    expect((line.firstElementChild as HTMLElement).style.width).toBe('25%');
  });

  it('the preview of a new post is only a picture: nothing plays and there are no buttons', async () => {
    const { box } = await draw('post-new', { preview: true });
    FakeObserver.show(box, 1);
    expect(playback.plays).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(box.querySelector('video')).not.toBeNull(); // the first picture is there at once
  });
});
