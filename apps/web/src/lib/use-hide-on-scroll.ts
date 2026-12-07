import { useEffect, useRef, useState, type RefObject } from 'react';

/** Close to the top of a list the bar is always shown. */
const TOP_ZONE = 48;
/** How far (in px) a person must keep scrolling down before the bar folds away, and up before it comes back. */
const HIDE_AFTER = 14;
const SHOW_AFTER = 10;
/**
 * While the bar slides, the screen under it changes height, and the browser can move the scroll position by itself
 * (for example at the very bottom of a list). Those moves are not the person's, so for a moment they are ignored.
 */
const SETTLE_MS = 320;

interface Memory {
  hidden: boolean;
  /** How far the person scrolled in the current direction (down is +, up is -). */
  run: number;
  /** Scroll events before this time (event.timeStamp) are ignored. */
  quietUntil: number;
}

/**
 * Tells when a bar above a scrolling screen should fold away: true while the person scrolls down, false as soon as they
 * scroll up, and always false near the top. Put `ref` on the box that holds the screen. Any list that scrolls inside it is heard,
 * so each screen needs no code of its own. Sideways scrolling (the story row, the group cards) is ignored.
 * `resetKey` is the screen (the route): when it changes the new screen starts at the top, so the bar comes back.
 */
export function useHideOnScroll<T extends HTMLElement>(resetKey: string): { ref: RefObject<T | null>; hidden: boolean } {
  const ref = useRef<T>(null);
  const [hidden, setHidden] = useState(false);
  const memory = useRef<Memory>({ hidden: false, run: 0, quietUntil: 0 });

  useEffect(() => {
    memory.current = { hidden: false, run: 0, quietUntil: 0 };
    setHidden(false);
  }, [resetKey]);

  useEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    // The last position of every list that scrolls, so each one is compared with itself.
    const last = new WeakMap<Element, number>();

    const set = (next: boolean, at: number) => {
      const m = memory.current;
      if (m.hidden === next) return;
      m.hidden = next;
      m.run = 0;
      m.quietUntil = at + SETTLE_MS;
      setHidden(next);
    };

    const onScroll = (event: Event) => {
      const el = event.target;
      if (!(el instanceof HTMLElement)) return;
      const top = Math.max(0, el.scrollTop); // an iPhone can bounce below 0
      const before = last.get(el) ?? top;
      last.set(el, top);
      const delta = top - before;
      if (delta === 0) return; // sideways scrolling
      const m = memory.current;
      if (event.timeStamp < m.quietUntil) return;
      if (top <= TOP_ZONE) {
        set(false, event.timeStamp);
        return;
      }
      // At the very end of the list the position can bounce or be corrected by the browser. That says nothing about what the person wants.
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return;
      m.run = Math.sign(m.run) === Math.sign(delta) ? m.run + delta : delta;
      if (m.run >= HIDE_AFTER) set(true, event.timeStamp);
      else if (m.run <= -SHOW_AFTER) set(false, event.timeStamp);
    };

    // "scroll" does not bubble, but it does pass the capture phase, so one listener on the box hears every list inside it.
    box.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => box.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  return { ref, hidden };
}
