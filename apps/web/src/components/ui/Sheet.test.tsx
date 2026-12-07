import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '@/test-utils';
import { Sheet } from './Sheet';

function Opener() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open comments
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Comments">
        <button type="button">Inside the sheet</button>
      </Sheet>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Sheet', () => {
  it('moves focus into the sheet without scrolling the page (the sheet is still below the screen while it slides up)', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const user = userEvent.setup();
    await renderApp(<Opener />);
    await user.click(screen.getByRole('button', { name: 'Open comments' }));
    const inside = screen.getByRole('button', { name: 'Inside the sheet' });
    expect(inside).toHaveFocus();
    // The focus call that the sheet made on its content asked the browser not to scroll.
    const call = focus.mock.contexts.findIndex((element) => element === inside);
    expect(call).toBeGreaterThanOrEqual(0);
    expect(focus.mock.calls[call]?.[0]).toEqual({ preventScroll: true });
  });

  it('gives focus back to the button that opened it, also without scrolling the list behind', async () => {
    const user = userEvent.setup();
    await renderApp(<Opener />);
    const opener = screen.getByRole('button', { name: 'Open comments' });
    await user.click(opener);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('slides the panel up over a veil that fades on its own (the veil no longer grows, and the panel is never see-through)', async () => {
    const user = userEvent.setup();
    await renderApp(<Opener />);
    await user.click(screen.getByRole('button', { name: 'Open comments' }));
    const panel = screen.getByRole('dialog');
    expect(panel).toHaveClass('bm-sheet-in');
    const veil = panel.parentElement;
    // The veil is drawn by .bm-veil::before. The box that holds the panel must not fade or grow, or the panel would too.
    expect(veil).toHaveClass('bm-veil');
    expect(veil).not.toHaveClass('bm-fade-in');
  });
});
