import type { Booking } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { bookingsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { loginAsMe, renderApp } from '@/test-utils';
import { Bookings } from './Bookings';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, bookingsApi: { list: vi.fn(), setStatus: vi.fn(), rate: vi.fn(), contact: vi.fn() } };
});

const ME_BRIEF = { id: 'me-0000001', name: 'Rafi Ahmed', avatarUrl: null, city: 'Lisbon' };
const OTHER_BRIEF = { id: 'person-0002', name: 'Rahim Uddin', avatarUrl: null, city: 'Lisbon' };

function booking(over: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-0001',
    service: { id: 'service-0001', title: 'Moving help with a van', category: 'shifting', rate: '€30 / hour' },
    customer: ME_BRIEF,
    provider: OTHER_BRIEF,
    day: '2026-12-20',
    slot: 'morning',
    address: 'Rua Augusta 10, Lisboa',
    status: 'requested',
    rating: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

const page = (items: Booking[], nextCursor: string | null = null) => ({ items, nextCursor });

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

async function openBookings() {
  return renderApp(
    <Routes>
      <Route path="/bookings" element={<Bookings />} />
      <Route path="/chats/:id" element={<Where />} />
    </Routes>,
    '/bookings',
  );
}

beforeEach(() => {
  for (const fn of Object.values(bookingsApi)) vi.mocked(fn).mockReset();
  vi.mocked(bookingsApi.list).mockImplementation(async (role) => (role === 'customer' ? page([booking()]) : page([])));
  useToast.getState().clear();
  loginAsMe();
});

describe('Bookings list', () => {
  it('starts with what I booked: service, status, provider, day, time of day and address', async () => {
    await openBookings();
    expect(await screen.findByRole('heading', { name: 'Moving help with a van' })).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(screen.getByText('Provider: Rahim Uddin')).toBeInTheDocument();
    expect(screen.getByText(/Dec/)).toBeInTheDocument();
    expect(screen.getByText(/Morning \(8-12\)/)).toBeInTheDocument();
    expect(screen.getByText('Address: Rua Augusta 10, Lisboa')).toBeInTheDocument();
    expect(bookingsApi.list).toHaveBeenCalledWith('customer', undefined);
  });

  it('always reminds people not to pay in advance', async () => {
    await openBookings();
    expect(await screen.findByRole('note')).toHaveTextContent('Never pay in advance to someone you do not know');
  });

  it('the second tab shows the bookings people made with me', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.list).mockImplementation(async (role) => (role === 'provider' ? page([booking({ customer: OTHER_BRIEF, provider: ME_BRIEF })]) : page([])));
    await openBookings();
    expect(await screen.findByText('You have not booked a service yet.')).toBeInTheDocument();
    const tab = screen.getByRole('button', { name: 'Booked with me' });
    await user.click(tab);
    expect(tab).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Customer: Rahim Uddin')).toBeInTheDocument();
    expect(bookingsApi.list).toHaveBeenCalledWith('provider', undefined);
  });

  it('has a friendly message for each empty tab', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.list).mockResolvedValue(page([]));
    await openBookings();
    expect(await screen.findByText('You have not booked a service yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Booked with me' }));
    expect(await screen.findByText('Nobody has booked you yet.')).toBeInTheDocument();
  });

  it('shows an error with a retry button', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.list).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await openBookings();
    const retry = await screen.findByRole('button', { name: /try again|retry/i });
    vi.mocked(bookingsApi.list).mockResolvedValue(page([booking()]));
    await user.click(retry);
    expect(await screen.findByRole('heading', { name: 'Moving help with a van' })).toBeInTheDocument();
  });

  it('loads the next page with the cursor from the server', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.list).mockResolvedValueOnce(page([booking()], 'cursor-2'));
    await openBookings();
    await screen.findByRole('heading', { name: 'Moving help with a van' });
    vi.mocked(bookingsApi.list).mockResolvedValueOnce(page([booking({ id: 'booking-0002', service: { id: 's2', title: 'Pipe repairs', category: 'plumber', rate: '€20' } })]));
    await user.click(screen.getByRole('button', { name: 'Show more bookings' }));
    expect(await screen.findByRole('heading', { name: 'Pipe repairs' })).toBeInTheDocument();
    expect(bookingsApi.list).toHaveBeenLastCalledWith('customer', 'cursor-2');
  });
});

describe('As the customer', () => {
  it('can cancel a waiting booking, but only after a confirmation', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.setStatus).mockResolvedValue(booking({ status: 'cancelled' }));
    await openBookings();
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Cancel this booking?');
    expect(bookingsApi.setStatus).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(bookingsApi.setStatus).toHaveBeenCalledWith('booking-0001', 'cancelled'));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
  });

  it('cannot accept, decline or complete a booking (only the provider can)', async () => {
    vi.mocked(bookingsApi.list).mockResolvedValue(page([booking({ status: 'accepted' })]));
    await openBookings();
    await screen.findByText('Accepted');
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as done' })).not.toBeInTheDocument();
  });

  it('can rate finished work from 1 to 5, once', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.list).mockResolvedValue(page([booking({ status: 'completed' })]));
    vi.mocked(bookingsApi.rate).mockResolvedValue(booking({ status: 'completed', rating: 4 }));
    await openBookings();
    await user.click(await screen.findByRole('button', { name: 'Rate 4 of 5' }));
    await waitFor(() => expect(bookingsApi.rate).toHaveBeenCalledWith('booking-0001', 4));
    expect(useToast.getState().message).toBe('Thank you for rating.');
    expect(await screen.findByText('Your rating: 4 / 5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rate 5 of 5' })).not.toBeInTheDocument();
  });

  it('shows the rating already given and no stars to press', async () => {
    vi.mocked(bookingsApi.list).mockResolvedValue(page([booking({ status: 'completed', rating: 5 })]));
    await openBookings();
    expect(await screen.findByText('Your rating: 5 / 5')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Rate this work' })).not.toBeInTheDocument();
  });

  it('Message opens a marketplace chat with the provider', async () => {
    const user = userEvent.setup();
    vi.mocked(bookingsApi.contact).mockResolvedValue({ id: 'chat-0000077' } as never);
    await openBookings();
    await user.click(await screen.findByRole('button', { name: 'Message Rahim Uddin about Moving help with a van' }));
    expect(bookingsApi.contact).toHaveBeenCalledWith('booking-0001');
    expect(await screen.findByTestId('where')).toHaveTextContent('/chats/chat-0000077');
  });

  it('a declined or cancelled booking has no buttons at all (no chat with someone who said no)', async () => {
    vi.mocked(bookingsApi.list).mockResolvedValue(page([booking({ id: 'b1', status: 'declined' }), booking({ id: 'b2', status: 'cancelled' })]));
    await openBookings();
    await screen.findByText('Declined');
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Message / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
  });
});

describe('As the provider', () => {
  const asProvider = (over: Partial<Booking> = {}) =>
    vi.mocked(bookingsApi.list).mockImplementation(async (role) => (role === 'provider' ? page([booking({ customer: OTHER_BRIEF, provider: ME_BRIEF, ...over })]) : page([])));

  async function openProviderTab() {
    const user = userEvent.setup();
    await openBookings();
    await user.click(await screen.findByRole('button', { name: 'Booked with me' }));
    return user;
  }

  it('does not see the address of a booking it has not accepted yet (privacy)', async () => {
    asProvider({ address: '' });
    await openProviderTab();
    expect(await screen.findByText('The address is shown after you accept.')).toBeInTheDocument();
    expect(screen.queryByText(/^Address:/)).not.toBeInTheDocument();
  });

  it('Accept moves the booking to "Accepted" at once, and the address then shows', async () => {
    asProvider({ address: '' });
    vi.mocked(bookingsApi.setStatus).mockResolvedValue(booking({ customer: OTHER_BRIEF, provider: ME_BRIEF, status: 'accepted', address: 'Rua Augusta 10, Lisboa' }));
    const user = await openProviderTab();
    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(bookingsApi.setStatus).toHaveBeenCalledWith('booking-0001', 'accepted'));
    expect(await screen.findByText('Accepted')).toBeInTheDocument();
    expect(screen.getByText('Address: Rua Augusta 10, Lisboa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as done' })).toBeInTheDocument();
  });

  it('Decline asks first, and only the confirm button declines', async () => {
    asProvider({ address: '' });
    vi.mocked(bookingsApi.setStatus).mockResolvedValue(booking({ customer: OTHER_BRIEF, provider: ME_BRIEF, status: 'declined', address: '' }));
    const user = await openProviderTab();
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    const dialog = await screen.findByRole('dialog');
    expect(bookingsApi.setStatus).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(bookingsApi.setStatus).toHaveBeenCalledWith('booking-0001', 'declined'));
    expect(await screen.findByText('Declined')).toBeInTheDocument();
  });

  it('an accepted booking can be marked as done', async () => {
    asProvider({ status: 'accepted' });
    vi.mocked(bookingsApi.setStatus).mockResolvedValue(booking({ customer: OTHER_BRIEF, provider: ME_BRIEF, status: 'completed' }));
    const user = await openProviderTab();
    await user.click(await screen.findByRole('button', { name: 'Mark as done' }));
    await waitFor(() => expect(bookingsApi.setStatus).toHaveBeenCalledWith('booking-0001', 'completed'));
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    // The provider cannot rate their own work; they see that the customer did not rate yet.
    expect(screen.getByText('Not rated yet')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Rate this work' })).not.toBeInTheDocument();
  });

  it('shows the customer’s rating once there is one', async () => {
    asProvider({ status: 'completed', rating: 3 });
    await openProviderTab();
    expect(await screen.findByText('Rating from the customer: 3 / 5')).toBeInTheDocument();
  });

  it('closes the confirmation and shows the reason when the server refuses', async () => {
    asProvider({ address: '' });
    vi.mocked(bookingsApi.setStatus).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const user = await openProviderTab();
    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Waiting')).toBeInTheDocument();
  });
});
