import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PRICE } from '@/lib/marketplace';
import { renderApp } from '@/test-utils';
import { Field, FIELD } from './Field';
import { PaymentSheet, type PayItem } from './PaymentSheet';
import { StarPicker, Stars } from './Stars';

describe('PaymentSheet (payments are switched off)', () => {
  it('stays closed when nothing was tapped', async () => {
    await renderApp(<PaymentSheet item={null} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each<[PayItem, string]>([
    ['verify', 'Verified badge'],
    ['pro', 'Profile & Service Boost (30 Days)'],
    ['boost', 'Featured Job Boost'],
  ])('%s: shows the preview price and says payments are not open', async (item, title) => {
    await renderApp(<PaymentSheet item={item} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText(title).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(PRICE[item]).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('note')).toHaveTextContent('Nothing was charged and nothing changed on your account');
    expect(within(dialog).getByText('Coming soon')).toBeInTheDocument();
  });

  it('the Pay button cannot be pressed, so nothing can be charged or granted', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    await renderApp(<PaymentSheet item="verify" onClose={onClose} />);
    const pay = screen.getByRole('button', { name: `Pay ${PRICE.verify}` });
    expect(pay).toBeDisabled();
    await user.click(pay);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('has no box at all for a card, MB WAY or Multibanco detail (security: never collect payment data here)', async () => {
    await renderApp(<PaymentSheet item="pro" onClose={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(within(dialog).getByText(/never ask for your card number, bank PIN or MB WAY code/i)).toBeInTheDocument();
  });

  it('closes with the close button and with the Escape key', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    await renderApp(<PaymentSheet item="boost" onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('Field', () => {
  it('links the label to the box, so a screen reader and a click on the label both work', async () => {
    const user = userEvent.setup();
    await renderApp(<Field label="Job title">{(p) => <input {...p} className={FIELD} />}</Field>);
    const box = screen.getByLabelText('Job title');
    await user.click(screen.getByText('Job title'));
    expect(box).toHaveFocus();
  });

  it('shows an error as an alert and marks the box as invalid, linked with aria-describedby', async () => {
    await renderApp(<Field label="Salary" error="Write the salary">{(p) => <input {...p} />}</Field>);
    const box = screen.getByLabelText('Salary');
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Write the salary');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAttribute('aria-describedby', alert.id);
  });

  it('shows a hint without an alert, and an error wins over the hint', async () => {
    const { rerender } = await renderApp(<Field label="City" hint="Where is the work?">{(p) => <input {...p} />}</Field>);
    expect(screen.getByText('Where is the work?')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('City')).not.toHaveAttribute('aria-invalid');
    rerender(<Field label="City" hint="Where is the work?" error="Pick a city">{(p) => <input {...p} />}</Field>);
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a city');
    expect(screen.queryByText('Where is the work?')).not.toBeInTheDocument();
  });

  it('can hide the label but keep it for screen readers', async () => {
    await renderApp(<Field label="Search" hideLabel>{(p) => <input {...p} placeholder="Search…" />}</Field>);
    expect(screen.getByLabelText('Search')).toBeInTheDocument();
    expect(screen.getByText('Search')).toHaveClass('sr-only-label');
  });
});

describe('Stars and StarPicker', () => {
  it('Stars is only decoration (hidden from screen readers)', async () => {
    const { container } = await renderApp(<Stars value={4.4} />);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelectorAll('svg')).toHaveLength(5);
  });

  it('StarPicker gives five buttons and reports 1 to 5', async () => {
    const onPick = vi.fn();
    const user = userEvent.setup();
    await renderApp(<StarPicker onPick={onPick} />);
    const group = screen.getByRole('group', { name: 'Rate this work' });
    expect(within(group).getAllByRole('button')).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'Rate 4 of 5' }));
    expect(onPick).toHaveBeenCalledWith(4);
  });

  it('StarPicker cannot be pressed while it is busy (no double rating)', async () => {
    const onPick = vi.fn();
    const user = userEvent.setup();
    await renderApp(<StarPicker onPick={onPick} busy />);
    await user.click(screen.getByRole('button', { name: 'Rate 5 of 5' }));
    expect(onPick).not.toHaveBeenCalled();
  });
});
