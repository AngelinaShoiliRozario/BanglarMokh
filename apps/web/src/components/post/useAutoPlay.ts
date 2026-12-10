import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { useReducedMotion } from '@/lib/motion';
import { arena, START_RATIO } from '@/lib/video-arena';
import { autoplayAllowed, readConnection } from '@/lib/video-autoplay';
import { useVideoPrefs } from '@/lib/video-prefs';

/** Every 5% of the box, so we hear about the moment it crosses 60% and about which of two boxes is more visible. */
const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);
/** A box counts as "near" one screen before it is visible. Only then do we ask the server for the first bytes of the video. */
const NEAR_MARGIN = '300px 0px';
/** A video that the person started leaves "forced" mode when less than this much of it is on screen. */
const FORCED_LEAVES = 0.15;

type Rects = Pick<IntersectionObserverEntry, 'intersectionRect' | 'boundingClientRect' | 'rootBounds'>;

/** How much of the box is on screen, 0 to 1. A box taller than the screen counts the screen as the whole box. */
export function visibleRatio(entry: Rects): number {
  const box = entry.boundingClientRect.height;
  const view = entry.rootBounds?.height ?? (typeof window === 'undefined' ? box : window.innerHeight);
  const whole = Math.min(box, view);
  return whole > 0 ? Math.min(1, entry.intersectionRect.height / whole) : 0;
}

/** Start a video. The browser may refuse sound before the person has tapped anything: then we try again without sound. */
export function startPlayback(el: HTMLVideoElement, onBlocked: () => void): void {
  const attempt = el.play() as Promise<void> | undefined;
  attempt?.catch((error: unknown) => {
    if ((error as { name?: string } | null)?.name !== 'NotAllowedError') return; // an AbortError just means it was paused again
    if (!el.muted) {
      el.muted = true;
      (el.play() as Promise<void> | undefined)?.catch(onBlocked);
    } else {
      onBlocked();
    }
  });
}

/** May videos start by themselves right now? Reads the setting, Data saver, the speed and "less motion", and listens for changes. */
export function useAutoplayAllowed(): boolean {
  const choice = useVideoPrefs((s) => s.autoplay);
  const reducedMotion = useReducedMotion();
  const [, refresh] = useState(0);
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    if (!connection?.addEventListener) return;
    const changed = () => refresh((n) => n + 1);
    connection.addEventListener('change', changed);
    return () => connection.removeEventListener('change', changed);
  }, []);
  return autoplayAllowed(choice, readConnection(), reducedMotion);
}

/**
 * The sound of one <video>. The store says what the person wants (one tap turns sound on for all the next videos).
 * The video itself can still be muted, because a browser may refuse sound before the person has tapped anything,
 * so the icon shows what the video really does, and a tap on it always does something.
 * `mounted` tells the hook that the <video> exists now.
 */
export function useVideoSound(video: RefObject<HTMLVideoElement | null>, mounted = true) {
  const soundOn = useVideoPrefs((s) => s.soundOn);
  const setSound = useVideoPrefs((s) => s.setSound);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.muted = !soundOn;
    setMuted(el.muted);
  }, [soundOn, mounted, video]);

  const toggle = () => {
    const el = video.current;
    const turnOn = el ? el.muted : !soundOn;
    if (el) {
      el.muted = !turnOn; // inside the tap, so the browser allows the sound
      setMuted(!turnOn);
    }
    setSound(turnOn);
  };
  return { muted, toggle, onVolumeChange: () => video.current && setMuted(video.current.muted) };
}

/**
 * A video in the feed that plays by itself (Change 3): it starts when 60% of its box is on screen, without sound,
 * stops when it leaves, and only one video plays at a time. It does not start by itself in Data saver mode, on a slow network,
 * or when the setting says so: then the person sees a Play button. It stops at the end (no loop) and shows "Play again".
 *
 * `enabled` is false for the preview of a new post: nothing there ever starts.
 */
export function useAutoPlay({ id, enabled }: { id: string; enabled: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const allowed = useAutoplayAllowed();
  const activeId = useSyncExternalStore(arena.subscribe, arena.active, () => null);

  const [nearScreen, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [forced, setForced] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const seen = useRef({ ratio: 0, top: 0 });
  const endedNow = useRef(false);
  endedNow.current = ended;

  // Without an IntersectionObserver (very old browsers) there is nothing to wait for: show the first picture at once.
  const near = !enabled || nearScreen || typeof IntersectionObserver === 'undefined';
  const eligible = enabled && !ended && !blocked && (allowed || forced);

  const report = useCallback(() => arena.report(id, { ...seen.current, eligible, forced }), [id, eligible, forced]);
  const latestReport = useRef(report);
  latestReport.current = report;

  // 1. Watch the box.
  useEffect(() => {
    const box = boxRef.current;
    if (!enabled || !box || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(
      (list) => {
        const entry = list[list.length - 1];
        if (!entry) return;
        seen.current = { ratio: visibleRatio(entry), top: entry.boundingClientRect.top };
        if (seen.current.ratio < FORCED_LEAVES) setForced(false);
        if (endedNow.current && seen.current.ratio < START_RATIO) {
          // It finished and the person scrolled away: next time it comes back it starts again from the beginning.
          setEnded(false);
          if (videoRef.current) videoRef.current.currentTime = 0;
        }
        latestReport.current();
      },
      { threshold: THRESHOLDS },
    );
    const preload = new IntersectionObserver((list) => list.some((e) => e.isIntersecting) && setNear(true), { rootMargin: NEAR_MARGIN });
    watch.observe(box);
    preload.observe(box);
    return () => {
      watch.disconnect();
      preload.disconnect();
      arena.leave(id);
    };
  }, [id, enabled]);

  // 2. Tell the arena when this video may (not) play by itself.
  useEffect(() => {
    if (enabled) report();
  }, [enabled, report]);

  // 3. A video stops when the tab is hidden and starts again when it is back.
  useEffect(() => {
    const changed = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);

  // 4. Play when the arena picks this video, pause when it picks another.
  //    `near` is in the list on purpose: the <video> is only drawn once its box is near the screen. When the person scrolls fast from far away,
  //    the arena can pick this video a moment before it is drawn, and then it has to start the moment it appears (not wait for a tap).
  const isActive = enabled && activeId === id && !hidden;
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isActive) {
      if (el.paused) {
        el.muted = !useVideoPrefs.getState().soundOn;
        startPlayback(el, () => setBlocked(true));
      }
    } else if (!el.paused) {
      el.pause();
    }
  }, [isActive, near]);

  const sound = useVideoSound(videoRef, near);

  /** The person tapped Play or Play again. Start inside the tap, and let this video win while it is on screen. */
  const play = () => {
    setBlocked(false);
    setForced(true);
    setEnded(false);
    const el = videoRef.current;
    if (!el) return;
    if (el.ended) el.currentTime = 0;
    el.muted = !useVideoPrefs.getState().soundOn;
    startPlayback(el, () => setBlocked(true));
  };

  return {
    boxRef,
    videoRef,
    /** The <video> may have its address now (it is near the screen). Before that the box shows only its colour. */
    near,
    playing,
    ended,
    blocked,
    play,
    sound,
    /** Put these on the <video>. */
    events: {
      onPlay: () => {
        setPlaying(true);
        setEnded(false);
      },
      onPause: () => setPlaying(false),
      onEnded: () => {
        setPlaying(false);
        setEnded(true);
        setForced(false);
      },
      onVolumeChange: sound.onVolumeChange,
    },
  };
}
