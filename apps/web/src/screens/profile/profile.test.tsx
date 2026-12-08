import type { UserProfile } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { cvApi, usersApi } from '@/lib/api/endpoints';
import { ME, loginAsMe, profile, renderApp } from '@/test-utils';
import { MyProfile, Profile } from './Profile';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    usersApi: { ...actual.usersApi, profile: vi.fn(), posts: vi.fn(), photos: vi.fn() },
    cvApi: { get: vi.fn(), put: vi.fn() },
  };
});

const SELF: UserProfile = profile({ id: ME.id, name: 'Rafi Ahmed', relation: 'self', friendCount: 3, groupCount: 1, helpedCount: 0, bio: 'I cook and I help new people.', district: 'Sylhet' });

async function openOwn() {
  vi.mocked(usersApi.profile).mockResolvedValue(SELF);
  await renderApp(
    <Routes>
      <Route path="/profile" element={<MyProfile />} />
    </Routes>,
    '/profile',
  );
  await screen.findByRole('heading', { level: 1, name: 'Rafi Ahmed' });
}

async function openVisitor(over: Partial<UserProfile> = {}) {
  vi.mocked(usersApi.profile).mockResolvedValue(profile(over));
  await renderApp(
    <Routes>
      <Route path="/u/:id" element={<Profile />} />
    </Routes>,
    '/u/friend-0001',
  );
  await screen.findByRole('heading', { level: 1, name: over.name ?? 'Rahim Uddin' });
}

beforeEach(() => {
  for (const fn of [usersApi.profile, usersApi.posts, usersApi.photos, cvApi.get, cvApi.put]) vi.mocked(fn).mockReset();
  vi.mocked(usersApi.posts).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(usersApi.photos).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(cvApi.get).mockResolvedValue({ cv: null });
  useToast.getState().clear();
  loginAsMe();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
});

describe('My profile (the CV/Profile tab)', () => {
  it('has the name, the two place lines and the three number tiles', async () => {
    await openOwn();
    expect(screen.getByText('Lives in Lisbon')).toBeInTheDocument();
    expect(screen.getByText('From Sylhet')).toBeInTheDocument();
    // Friends and Groups are the two sides of the Community screen now.
    expect(screen.getByRole('link', { name: /Friends/ })).toHaveAttribute('href', '/community?view=friends');
    expect(screen.getByRole('link', { name: /Groups/ })).toHaveAttribute('href', '/community?view=groups');
    expect(screen.getByText('People helped')).toBeInTheDocument();
  });

  it('has the Employer Panel button, which goes to the company portal', async () => {
    await openOwn();
    expect(screen.getByRole('link', { name: /Employer Panel/ })).toHaveAttribute('href', '/company');
  });

  it('has the edit and settings buttons', async () => {
    await openOwn();
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile/edit');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  });

  it('has the CV builder, and it is only here', async () => {
    await openOwn();
    expect(screen.getByRole('heading', { name: '1-Click Portuguese CV Builder' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Full Name')).toBeInTheDocument();
  });

  it('"Get Verified" only opens the "coming soon" sheet: nothing can be bought and nothing is granted', async () => {
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'Get verified for €4.99' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /^Pay / })).toBeDisabled();
    expect(within(dialog).getByRole('note')).toBeInTheDocument();
    expect(dialog.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });

  it('the "Pro" card opens the same "coming soon" sheet', async () => {
    const user = userEvent.setup();
    await openOwn();
    expect(screen.getByRole('heading', { name: 'Boost Your Profile / Service' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Upgrade' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /^Pay / })).toBeDisabled();
  });

  it('the Share button copies the public profile address (our own address and the id, nothing else)', async () => {
    const user = userEvent.setup();
    await openOwn();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Share profile' }));
    await waitFor(() => expect(write).toHaveBeenCalledWith(`${window.location.origin}/u/${ME.id}`));
    expect(String(write.mock.calls[0]?.[0])).not.toMatch(/phone|bio|cook/i);
    expect(useToast.getState().kind).toBe('info');
  });

  it('the Share button uses the share menu of the phone when there is one, and closing it is not an error', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'Share profile' }));
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/u/${ME.id}` })));
    expect(useToast.getState().message).toBeNull();
  });

  it('"View as others" shows the page the way a visitor sees it, and the visitor buttons are only a picture', async () => {
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'View as others' }));
    expect(screen.getByRole('button', { name: 'Viewing as others' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Employer Panel/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Get verified/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '1-Click Portuguese CV Builder' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Boost Your Profile / Service' })).not.toBeInTheDocument();
    // Nothing in the preview can be pressed, so nothing can be sent to the server by accident.
    expect(screen.queryByRole('button', { name: /Add friend|Message|More options/ })).not.toBeInTheDocument();
    // The same button goes back to the real page.
    await user.click(screen.getByRole('button', { name: 'Viewing as others' }));
    expect(screen.getByRole('link', { name: 'Edit profile' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Full Name')).toBeInTheDocument();
  });

  it('the tabs show an empty text for new people', async () => {
    const user = userEvent.setup();
    await openOwn();
    expect(await screen.findByText('You have not posted anything yet. Share news or ask the community for help.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Photos' }));
    expect(await screen.findByText('No photos to show yet.')).toBeInTheDocument();
  });
});

describe("Somebody else's profile", () => {
  it('a friend sees the profile, but never the employer button, the verify pill, the Pro card or the CV builder', async () => {
    await openVisitor();
    expect(screen.queryByRole('link', { name: /Employer Panel/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Get verified/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Boost Your Profile / Service' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '1-Click Portuguese CV Builder' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('PT Phone')).not.toBeInTheDocument();
    expect(cvApi.get).not.toHaveBeenCalled();
  });

  it('a visitor never has the "View as others" button: it is only for your own page', async () => {
    await openVisitor();
    expect(screen.queryByRole('button', { name: /as others/ })).not.toBeInTheDocument();
  });

  it('a friend has the Message button and the "more" button, and no edit or settings buttons', async () => {
    await openVisitor();
    expect(screen.getByRole('button', { name: 'Message' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More options' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('a stranger sees only the basic card: no bio, no home district, no number tiles, no CV (privacy)', async () => {
    await openVisitor({ relation: 'none', name: 'Sumaiya Akter', bio: 'My private bio', district: 'Sylhet', friendCount: 40 });
    expect(screen.queryByText('My private bio')).not.toBeInTheDocument();
    expect(screen.queryByText(/Sylhet/)).not.toBeInTheDocument();
    expect(screen.queryByText('40')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add .*Sumaiya Akter|Add friend/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('PT Phone')).not.toBeInTheDocument();
  });

  it('the phone number is never shown on a profile, whoever looks', async () => {
    const user = userEvent.setup();
    await openVisitor();
    await user.click(screen.getByRole('button', { name: 'About' }));
    const about = screen.getByRole('region', { name: 'About' });
    expect(within(about).getByText(/private/i)).toBeInTheDocument();
    expect(about.textContent).not.toMatch(/\+?\d[\d ]{6,}/);
  });

  it('opening my own address as a visitor page sends me to my own profile', async () => {
    vi.mocked(usersApi.profile).mockResolvedValue(SELF);
    await renderApp(
      <Routes>
        <Route path="/u/:id" element={<Profile />} />
        <Route path="/profile" element={<p>my own page</p>} />
      </Routes>,
      `/u/${ME.id}`,
    );
    expect(await screen.findByText('my own page')).toBeInTheDocument();
  });
});
