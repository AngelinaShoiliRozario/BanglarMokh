import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fractionAt, ProgressHairline, ProgressLine } from './ProgressLine';

describe('fractionAt', () => {
  it('turns the place of a finger into a number from 0 to 1', () => {
    expect(fractionAt(150, { left: 50, width: 200 })).toBe(0.5);
    expect(fractionAt(0, { left: 50, width: 200 })).toBe(0);
    expect(fractionAt(999, { left: 50, width: 200 })).toBe(1);
    expect(fractionAt(100, { left: 0, width: 0 })).toBe(0); // no size yet: no crash, no NaN
  });
});

describe('ProgressLine', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 24, width: 200, height: 24, x: 0, y: 0, toJSON: () => ({}) });
  });
  afterEach(() => vi.restoreAllMocks());

  const setup = (over: Partial<Parameters<typeof ProgressLine>[0]> = {}) => {
    const props = { current: 30, duration: 120, label: 'Video position', onSeek: vi.fn(), onScrubStart: vi.fn(), onScrubEnd: vi.fn(), ...over };
    render(<ProgressLine {...props} />);
    return { props, slider: screen.getByRole('slider', { name: 'Video position' }) };
  };

  it('is a real slider with the place and the length for screen readers', () => {
    const { slider } = setup();
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '120');
    expect(slider).toHaveAttribute('aria-valuenow', '30');
    expect(slider).toHaveAttribute('aria-valuetext', '0:30 / 2:00');
  });

  it('shows no time by itself and the line is thin: 3px', () => {
    const { slider } = setup();
    expect(screen.queryByText(/\d:\d\d \/ /)).not.toBeInTheDocument();
    const line = slider.firstElementChild as HTMLElement;
    expect(line.className).toContain('h-[3px]');
    expect((line.firstElementChild as HTMLElement).style.width).toBe('25%');
  });

  it('a finger moves the video, the line grows and the time shows only while dragging', () => {
    const { props, slider } = setup();
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1, pointerType: 'touch' });
    expect(props.onScrubStart).toHaveBeenCalledTimes(1);
    expect(props.onSeek).toHaveBeenLastCalledWith(60);
    expect(screen.getByText('1:00 / 2:00')).toBeInTheDocument();
    expect((slider.firstElementChild as HTMLElement).className).toContain('h-[7px]');

    fireEvent.pointerMove(slider, { clientX: 150, pointerId: 1, pointerType: 'touch' });
    expect(props.onSeek).toHaveBeenLastCalledWith(90);
    expect(screen.getByText('1:30 / 2:00')).toBeInTheDocument();

    fireEvent.pointerUp(slider, { clientX: 150, pointerId: 1, pointerType: 'touch' });
    expect(props.onScrubEnd).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/\d:\d\d \/ /)).not.toBeInTheDocument();
    expect((slider.firstElementChild as HTMLElement).className).toContain('h-[3px]');
  });

  it('moving a mouse over it without pressing does nothing', () => {
    const { props, slider } = setup();
    fireEvent.pointerMove(slider, { clientX: 150, pointerId: 1, pointerType: 'mouse' });
    expect(props.onSeek).not.toHaveBeenCalled();
  });

  it('only the main mouse button drags', () => {
    const { props, slider } = setup();
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1, pointerType: 'mouse', button: 2 });
    expect(props.onSeek).not.toHaveBeenCalled();
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1, pointerType: 'mouse', button: 0 });
    expect(props.onSeek).toHaveBeenCalledWith(60);
  });

  it('a cancelled touch (the phone took the finger away) ends the drag', () => {
    const { props, slider } = setup();
    fireEvent.pointerDown(slider, { clientX: 20, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerCancel(slider, { pointerId: 1, pointerType: 'touch' });
    expect(props.onScrubEnd).toHaveBeenCalledTimes(1);
  });

  it('does nothing while the length is not known yet', () => {
    const { props, slider } = setup({ duration: 0 });
    fireEvent.pointerDown(slider, { clientX: 100, pointerId: 1, pointerType: 'touch' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(props.onSeek).not.toHaveBeenCalled();
    expect(slider).toHaveAttribute('aria-disabled', 'true');
  });

  it('the arrow keys move by 5 seconds, Home and End jump, and the video never goes past its end', () => {
    const { props, slider } = setup({ current: 118 });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(props.onSeek).toHaveBeenLastCalledWith(119.9);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(props.onSeek).toHaveBeenLastCalledWith(113);
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(props.onSeek).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(slider, { key: 'End' });
    expect(props.onSeek).toHaveBeenLastCalledWith(119.9);
    fireEvent.keyDown(slider, { key: 'a' });
    expect(props.onSeek).toHaveBeenCalledTimes(4);
  });
});

describe('ProgressHairline (the line in the feed)', () => {
  it('is only a picture: 3px, hidden from screen readers, and it cannot be touched', () => {
    const { container } = render(<ProgressHairline current={15} duration={60} />);
    const line = container.firstElementChild as HTMLElement;
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line.className).toContain('h-[3px]');
    expect(line.className).toContain('pointer-events-none');
    expect((line.firstElementChild as HTMLElement).style.width).toBe('25%');
  });

  it('is empty when the length is not known', () => {
    const { container } = render(<ProgressHairline current={15} duration={0} />);
    expect(((container.firstElementChild as HTMLElement).firstElementChild as HTMLElement).style.width).toBe('0%');
  });
});
