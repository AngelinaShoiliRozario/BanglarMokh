import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useHideOnScroll } from './use-hide-on-scroll';

function Probe({ screenName = 'home' }: { screenName?: string }) {
  const { ref, hidden } = useHideOnScroll<HTMLDivElement>(screenName);
  return (
    <div ref={ref}>
      <div data-testid="list" />
      <div data-testid="row" />
      <output>{hidden ? 'hidden' : 'shown'}</output>
    </div>
  );
}

/** Makes `el` look like a list that is 2000 px tall in a 600 px window, scrolled to `top`, and tells the page it scrolled at time `at`. */
function scrollTo(el: HTMLElement, top: number, at: number, size = { scrollHeight: 2000, clientHeight: 600 }) {
  Object.defineProperty(el, 'scrollTop', { value: top, configurable: true });
  Object.defineProperty(el, 'scrollHeight', { value: size.scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: size.clientHeight, configurable: true });
  const event = new Event('scroll');
  Object.defineProperty(event, 'timeStamp', { value: at });
  act(() => {
    el.dispatchEvent(event);
  });
}

const state = () => screen.getByRole('status').textContent;

describe('useHideOnScroll', () => {
  it('starts shown', () => {
    render(<Probe />);
    expect(state()).toBe('shown');
  });

  it('hides when the person keeps scrolling down', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0); // the first event only remembers where the list is
    scrollTo(list, 130, 16);
    expect(state()).toBe('hidden');
  });

  it('ignores a tiny scroll down (a nudge of the finger)', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 106, 16);
    expect(state()).toBe('shown');
  });

  it('adds up several small scrolls into one direction', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 106, 16);
    scrollTo(list, 112, 32);
    scrollTo(list, 118, 48);
    expect(state()).toBe('hidden');
  });

  it('comes back as soon as the person scrolls up a little', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 160, 16);
    expect(state()).toBe('hidden');
    scrollTo(list, 140, 1000); // well after the bar finished sliding
    expect(state()).toBe('shown');
  });

  it('does not react to the small moves the browser makes while the bar slides', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 160, 16);
    expect(state()).toBe('hidden');
    scrollTo(list, 120, 100); // 84 ms later: the screen grew and the browser moved the list
    expect(state()).toBe('hidden');
  });

  it('is always shown near the top of the list', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 160, 16);
    expect(state()).toBe('hidden');
    scrollTo(list, 20, 1000);
    expect(state()).toBe('shown');
  });

  it('ignores sideways scrolling, because the position from the top does not change', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    const row = screen.getByTestId('row');
    scrollTo(list, 100, 0);
    scrollTo(row, 0, 16);
    scrollTo(row, 0, 32);
    scrollTo(list, 100, 48);
    expect(state()).toBe('shown');
  });

  it('keeps every list apart: the move of one list is never compared with another list', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    const row = screen.getByTestId('row');
    scrollTo(list, 900, 0);
    scrollTo(row, 0, 16); // a different list at 0 must not look like "scrolled up by 900"
    expect(state()).toBe('shown');
  });

  it('does not come back from a bounce at the very end of the list', () => {
    render(<Probe />);
    const list = screen.getByTestId('list');
    scrollTo(list, 1300, 0);
    scrollTo(list, 1340, 16);
    expect(state()).toBe('hidden');
    // 1400 + 600 = 2000 is the end of the list. An iPhone overshoots past the end and springs back to it (a bounce).
    scrollTo(list, 1400, 1000);
    scrollTo(list, 1430, 1016);
    scrollTo(list, 1400, 1032);
    expect(state()).toBe('hidden');
    // The screen under the bar grew, so the browser pulled the list back to its new end: also not the person.
    scrollTo(list, 1346, 1048, { scrollHeight: 2000, clientHeight: 654 });
    expect(state()).toBe('hidden');
  });

  it('shows the bar again when the screen changes', () => {
    const { rerender } = render(<Probe screenName="home" />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 160, 16);
    expect(state()).toBe('hidden');
    rerender(<Probe screenName="jobs" />);
    expect(state()).toBe('shown');
  });

  it('can hide again after the screen changed', () => {
    const { rerender } = render(<Probe screenName="home" />);
    const list = screen.getByTestId('list');
    scrollTo(list, 100, 0);
    scrollTo(list, 160, 16);
    rerender(<Probe screenName="jobs" />);
    scrollTo(list, 100, 2000);
    scrollTo(list, 160, 2016);
    expect(state()).toBe('hidden');
  });
});
