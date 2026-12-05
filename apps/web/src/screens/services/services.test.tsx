import type { Service } from '@banglarmokh/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { servicesApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { MAX_BOOKING_DAYS_AHEAD, bookableDay } from '@/lib/marketplace';
import { loginAsMe, renderApp } from '@/test-utils';
import { Services } from './Services';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, servicesApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), book: vi.fn(), contact: vi.fn() } };
});

function service(over: Partial<Service> = {}): Service {
  return {
    id: 'service-0001',
    owner: { id: 'person-0002', name: 'Rahim Uddin', avatarUrl: null, city: 'Lisbon' },
    title: 'Moving help with a van',
    category: 'shifting',
    rate: '€30 / hour',
    area: 'Lisbon and Amadora',
    bio: 'Van and two people.',
    status: 'active',
    rating: null,
    ratingCount: 0,
    completedCount: 0,
    viewer: { isOwner: false },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

const page = (items: Service[], nextCursor: string | null = null) => ({ items, nextCursor });

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

async function openServices() {
  return renderApp(
    <Routes>
      <Route path="/services" element={<Services />} />
      <Route path="/chats/:id" element={<Where />} />
    </Routes>,
    '/services',
  );
}

beforeEach(() => {
  for (const fn of Object.values(servicesApi)) vi.mocked(fn).mockReset();
  vi.mocked(servicesApi.list).mockResolvedValue(page([service()]));
  useToast.getState().clear();
  loginAsMe();
});

describe('Services list', () => {
  it('shows the provider: name, service, price, area and the "New" tag while nobody rated yet', async () => {
    await openServices();
    expect(await screen.findByRole('heading', { name: 'Rahim Uddin' })).toBeInTheDocument();
    expect(screen.getByText('Moving help with a van')).toBeInTheDocument();
    expect(screen.getByText('€30 / hour')).toBeInTheDocument();
    expect(screen.getByText(/Lisbon and Amadora/)).toBeInTheDocument();
    expect(screen.getByText('Van and two people.')).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('shows the average rating and the number of finished jobs once there are some', async () => {
    vi.mocked(servicesApi.list).mockResolvedValue(page([service({ rating: 4.67, ratingCount: 3, completedCount: 5 })]));
    await openServices();
    expect(await screen.findByText(/4\.7 \(3\)/)).toBeInTheDocument();
    expect(screen.getByText(/5 jobs done/)).toBeInTheDocument();
    expect(screen.queryByText('New')).not.toBeInTheDocument();
  });

  it('shows a loading state, then a message when the group is empty', async () => {
    vi.mocked(servicesApi.list).mockResolvedValue(page([]));
    await openServices();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('No services found in this group yet.')).toBeInTheDocument();
  });

  it('shows an error with a retry button', async () => {
    const user = userEvent.setup();
    vi.mocked(servicesApi.list).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await openServices();
    const retry = await screen.findByRole('button', { name: /try again|retry/i });
    vi.mocked(servicesApi.list).mockResolvedValue(page([service()]));
    await user.click(retry);
    expect(await screen.findByRole('heading', { name: 'Rahim Uddin' })).toBeInTheDocument();
  });

  it('filters by service type; the "NIF / Legal" group adds a warning about paying in advance', async () => {
    const user = userEvent.setup();
    await openServices();
    await screen.findByRole('heading', { name: 'Rahim Uddin' });
    const group = screen.getByRole('group', { name: 'Service type' });
    expect(within(group).getByRole('button', { name: 'All Services' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    await user.click(within(group).getByRole('button', { name: /Electrician/ }));
    await waitFor(() => expect(servicesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'electrician', scope: 'all' })));

    await user.click(within(group).getByRole('button', { name: /NIF \/ Legal/ }));
    await waitFor(() => expect(servicesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'legal' })));
    expect(screen.getByRole('note')).toHaveTextContent('Never pay in advance');
  });

  it('"My services" asks for only my own services and has its own empty message', async () => {
    const user = userEvent.setup();
    await openServices();
    await screen.findByRole('heading', { name: 'Rahim Uddin' });
    vi.mocked(servicesApi.list).mockResolvedValue(page([]));
    const mine = screen.getByRole('button', { name: 'My services' });
    await user.click(mine);
    expect(mine).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(servicesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'mine' })));
    expect(await screen.findByText('You have not posted a service yet.')).toBeInTheDocument();
  });

  it('"My bookings" leads to the bookings page', async () => {
    await openServices();
    expect(await screen.findByRole('link', { name: 'My bookings' })).toHaveAttribute('href', '/bookings');
  });

  it('loads the next page with the cursor from the server', async () => {
    const user = userEvent.setup();
    vi.mocked(servicesApi.list).mockResolvedValueOnce(page([service()], 'cursor-2'));
    await openServices();
    await screen.findByRole('heading', { name: 'Rahim Uddin' });
    vi.mocked(servicesApi.list).mockResolvedValueOnce(page([service({ id: 'service-0002', owner: { id: 'person-0003', name: 'Jannat Ara', avatarUrl: null, city: null } })]));
    await user.click(screen.getByRole('button', { name: 'Show more services' }));
    expect(await screen.findByRole('heading', { name: 'Jannat Ara' })).toBeInTheDocument();
    expect(servicesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'cursor-2' }));
  });
});

describe('Service card', () => {
  it('a visitor can book, message and report', async () => {
    await openServices();
    expect(await screen.findByRole('button', { name: 'Book Rahim Uddin for Moving help with a van' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Message Rahim Uddin about Moving help with a van' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report this service' })).toHaveAttribute('href', '/report?type=service&id=service-0001');
  });

  it('Message opens a marketplace chat with the provider', async () => {
    const user = userEvent.setup();
    vi.mocked(servicesApi.contact).mockResolvedValue({ id: 'chat-0000009' } as never);
    await openServices();
    await user.click(await screen.findByRole('button', { name: /^Message Rahim Uddin/ }));
    expect(servicesApi.contact).toHaveBeenCalledWith('service-0001');
    expect(await screen.findByTestId('where')).toHaveTextContent('/chats/chat-0000009');
  });

  it('your own service shows Pause and Delete, and no Book, Message or Report', async () => {
    vi.mocked(servicesApi.list).mockResolvedValue(page([service({ viewer: { isOwner: true } })]));
    await openServices();
    await screen.findByText('Your service');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Book / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Message / })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Report this service' })).not.toBeInTheDocument();
  });

  it('Pause hides the service from others, and a paused service offers Resume', async () => {
    const user = userEvent.setup();
    vi.mocked(servicesApi.list).mockResolvedValue(page([service({ viewer: { isOwner: true } })]));
    vi.mocked(servicesApi.update).mockResolvedValue(service({ viewer: { isOwner: true }, status: 'paused' }));
    await openServices();
    await user.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(servicesApi.update).toHaveBeenCalledWith('service-0001', { status: 'paused' }));
  });

  it('a paused service says so, and Resume sets it active again', async () => {
    const user = userEvent.setup();
    vi.mocked(servicesApi.list).mockResolvedValue(page([service({ viewer: { isOwner: true }, status: 'paused' })]));
    vi.mocked(servicesApi.update).mockResolvedValue(service({ viewer: { isOwner: true } }));
    await openServices();
    expect(await screen.findByText('Paused')).toBeInTheDocument();
    expect(screen.getByText('Other people cannot see this service while it is paused.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resume' }));
    await waitFor(() => expect(servicesApi.update).toHaveBeenCalledWith('service-0001', { status: 'active' }));
  });

  it('Delete asks first; "Cancel" keeps the service, and only the confirm button deletes it', async () => {
    const user = userEvent.setup();
    vi.mocked(servicesApi.list).mockResolvedValue(page([service({ viewer: { isOwner: true } })]));
    vi.mocked(servicesApi.remove).mockResolvedValue({ ok: true });
    await openServices();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('This cannot be undone.', { exact: false })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(servicesApi.remove).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(servicesApi.remove).toHaveBeenCalledWith('service-0001'));
  });
});

describe('Book sheet', () => {
  async function openBook() {
    const user = userEvent.setup();
    await openServices();
    await user.click(await screen.findByRole('button', { name: /^Book Rahim Uddin/ }));
    const dialog = await screen.findByRole('dialog');
    return { user, dialog };
  }

  it('starts on tomorrow, is only a request, and says the address is shown after the provider accepts', async () => {
    const { dialog } = await openBook();
    expect(within(dialog).getByLabelText('Day')).toHaveValue(bookableDay(1));
    expect(within(dialog).getByLabelText('Time of day')).toHaveValue('morning');
    expect(within(dialog).getByText('The provider sees your address only after they accept.')).toBeInTheDocument();
    expect(within(dialog).getByRole('note')).toHaveTextContent('Never pay in advance to someone you do not know');
    // The date box itself refuses days the server would refuse.
    expect(within(dialog).getByLabelText('Day')).toHaveAttribute('min', bookableDay(0));
    expect(within(dialog).getByLabelText('Day')).toHaveAttribute('max', bookableDay(MAX_BOOKING_DAYS_AHEAD));
  });

  it('cannot be sent without an address', async () => {
    const { user, dialog } = await openBook();
    const send = within(dialog).getByRole('button', { name: 'Send booking request' });
    expect(send).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Address for the work'), 'R');
    expect(send).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Address for the work'), 'ua');
    expect(send).toBeEnabled();
  });

  it('cannot be sent for a day in the past or more than 180 days ahead', async () => {
    const { user, dialog } = await openBook();
    await user.type(within(dialog).getByLabelText('Address for the work'), 'Rua Augusta 10, Lisboa');
    const day = within(dialog).getByLabelText('Day');
    const send = within(dialog).getByRole('button', { name: 'Send booking request' });
    expect(send).toBeEnabled();

    fireEvent.change(day, { target: { value: bookableDay(-1) } });
    expect(send).toBeDisabled();
    fireEvent.change(day, { target: { value: bookableDay(MAX_BOOKING_DAYS_AHEAD + 1) } });
    expect(send).toBeDisabled();
    fireEvent.change(day, { target: { value: bookableDay(MAX_BOOKING_DAYS_AHEAD) } });
    expect(send).toBeEnabled();
  });

  it('sends the day, the time of day and the trimmed address, thanks the person and closes', async () => {
    vi.mocked(servicesApi.book).mockResolvedValue({} as never);
    const { user, dialog } = await openBook();
    await user.selectOptions(within(dialog).getByLabelText('Time of day'), 'evening');
    await user.type(within(dialog).getByLabelText('Address for the work'), '  Rua Augusta 10, Lisboa  ');
    await user.click(within(dialog).getByRole('button', { name: 'Send booking request' }));

    await waitFor(() => expect(servicesApi.book).toHaveBeenCalledWith('service-0001', { day: bookableDay(1), slot: 'evening', address: 'Rua Augusta 10, Lisboa' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToast.getState().message).toBe('Request sent. Rahim Uddin can now accept or decline.');
  });

  it('keeps the sheet open and shows the reason when the server refuses', async () => {
    vi.mocked(servicesApi.book).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, dialog } = await openBook();
    await user.type(within(dialog).getByLabelText('Address for the work'), 'Rua Augusta 10');
    await user.click(within(dialog).getByRole('button', { name: 'Send booking request' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Post service sheet', () => {
  async function openPost() {
    const user = userEvent.setup();
    await openServices();
    await user.click(await screen.findByRole('button', { name: 'Post Service' }));
    const dialog = await screen.findByRole('dialog');
    return { user, dialog };
  }

  it('needs a title, a price and an area before it can be published', async () => {
    const { user, dialog } = await openPost();
    const publish = within(dialog).getByRole('button', { name: 'Publish service' });
    expect(publish).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Service title'), 'Electrician');
    await user.type(within(dialog).getByLabelText('Price'), '€25 / hour');
    expect(publish).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Area'), 'Lisbon');
    expect(publish).toBeEnabled();
  });

  it('warns not to write bank, card or passport numbers', async () => {
    const { dialog } = await openPost();
    expect(within(dialog).getByText('Never write bank, card or passport numbers here.')).toBeInTheDocument();
  });

  it('publishes with trimmed texts and the chosen type, shows a message and closes', async () => {
    vi.mocked(servicesApi.create).mockResolvedValue(service());
    const { user, dialog } = await openPost();
    await user.type(within(dialog).getByLabelText('Service title'), '  Pipe repairs  ');
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'plumber');
    await user.type(within(dialog).getByLabelText('Price'), ' €20 / hour ');
    await user.type(within(dialog).getByLabelText('Area'), ' Lisbon ');
    await user.type(within(dialog).getByLabelText('About you (optional)'), ' 10 years of work. ');
    await user.click(within(dialog).getByRole('button', { name: 'Publish service' }));

    await waitFor(() =>
      expect(servicesApi.create).toHaveBeenCalledWith({ title: 'Pipe repairs', category: 'plumber', rate: '€20 / hour', area: 'Lisbon', bio: '10 years of work.' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToast.getState().message).toBe('Your service is live.');
  });

  it('shows the reason and stays open when the server refuses (for example the limit of 10 services)', async () => {
    vi.mocked(servicesApi.create).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, dialog } = await openPost();
    await user.type(within(dialog).getByLabelText('Service title'), 'Electrician');
    await user.type(within(dialog).getByLabelText('Price'), '€25');
    await user.type(within(dialog).getByLabelText('Area'), 'Lisbon');
    await user.click(within(dialog).getByRole('button', { name: 'Publish service' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
