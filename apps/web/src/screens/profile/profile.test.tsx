import type { UserProfile } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { profileApi, usersApi } from '@/lib/api/endpoints';
import { ME, loginAsMe, profile, renderApp } from '@/test-utils';
import { MyProfile, Profile } from './Profile';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    usersApi: { ...actual.usersApi, profile: vi.fn(), posts: vi.fn(), photos: vi.fn() },
    profileApi: { ...actual.profileApi, myWork: vi.fn(), workOf: vi.fn() },
  };
});

const SELF: UserProfile = profile({
  id: ME.id,
  name: 'Rafi Ahmed',
  relation: 'self',
  friendCount: 3,
  groupCount: 1,
  helpedCount: 0,
  bio: 'I cook and I help new people.',
  district: 'Sylhet',
  trade: 'Kitchen helper',
  skills: ['Cooking', 'Cleaning'],
  languages: [
    { name: 'Bangla', level: 'native' },
    { name: 'Portuguese', level: 'a2' },
  ],
});

const JOB = { id: 'job-0000001', title: 'Dishwasher', employer: 'Pastelaria Sol', city: 'Lisbon', startMonth: '2024-03', endMonth: null, confirmed: false };
const COURSE = { id: 'trn-0000001', kind: 'training' as const, title: 'HACCP', issuer: 'ACT Lisbon', year: 2024, validUntil: null };

async function openOwn(over: Partial<UserProfile> = {}) {
  vi.mocked(usersApi.profile).mockResolvedValue({ ...SELF, ...over });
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
  for (const fn of [usersApi.profile, usersApi.posts, usersApi.photos, profileApi.myWork, profileApi.workOf]) vi.mocked(fn).mockReset();
  vi.mocked(usersApi.posts).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(usersApi.photos).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(profileApi.myWork).mockResolvedValue({ history: [], training: [] });
  vi.mocked(profileApi.workOf).mockResolvedValue({ history: [], training: [] });
  useToast.getState().clear();
  loginAsMe();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
});

describe('My profile', () => {
  it('has the name, the trade, the two place lines and one quiet line of counts (no number tiles)', async () => {
    await openOwn();
    // The trade shows under the name, and again as a row of the Overview.
    expect(screen.getAllByText('Kitchen helper')).toHaveLength(2);
    expect(screen.getByText('Lives in Lisbon')).toBeInTheDocument();
    expect(screen.getByText('From Sylhet')).toBeInTheDocument();
    // Friends and Groups are the two sides of the Community screen.
    expect(screen.getByRole('link', { name: '3 friends' })).toHaveAttribute('href', '/community?view=friends');
    expect(screen.getByRole('link', { name: '1 group' })).toHaveAttribute('href', '/community?view=groups');
    expect(screen.getByText('0 people helped')).toBeInTheDocument();
  });

  it('has the edit, share and settings buttons', async () => {
    await openOwn();
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile/edit');
    expect(screen.getByRole('button', { name: 'Share profile' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  });

  it('has an account switch instead of the "Employer Panel" button, and the company page is one tap away', async () => {
    const user = userEvent.setup();
    await openOwn();
    expect(screen.queryByRole('link', { name: /Employer Panel/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch account. Now: personal profile.' }));
    const dialog = await screen.findByRole('dialog', { name: 'Switch account' });
    expect(within(dialog).getByRole('button', { name: /Personal profile/ })).toHaveAttribute('aria-current', 'true');
    expect(within(dialog).getByRole('button', { name: /Company page/ })).toBeInTheDocument();
  });

  it('has none of the old extras: no CV builder box, no paid "verified" pill, no Pro card', async () => {
    await openOwn();
    expect(screen.queryByRole('heading', { name: '1-Click Portuguese CV Builder' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Full Name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Get verified/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Boost Your Profile / Service' })).not.toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });

  it('opens on the Overview: trade, languages with their level, skills, and the phone number marked private', async () => {
    await openOwn();
    expect(screen.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true');
    const overview = screen.getByRole('region', { name: 'Overview' });
    expect(within(overview).getByText('Trade')).toBeInTheDocument();
    expect(within(overview).getByText('Bangla · Native')).toBeInTheDocument();
    expect(within(overview).getByText('Portuguese · A2')).toBeInTheDocument();
    expect(within(overview).getByText('Cooking')).toBeInTheDocument();
    expect(within(overview).getByText('Cleaning')).toBeInTheDocument();
    expect(within(overview).getByText('Private')).toBeInTheDocument();
    expect(overview.textContent).not.toMatch(/\+?\d[\d ]{6,}/);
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
    expect(screen.queryByRole('button', { name: /Switch account/ })).not.toBeInTheDocument();
    // The numbers are not links in the preview.
    expect(screen.queryByRole('link', { name: '3 friends' })).not.toBeInTheDocument();
    // Nothing in the preview can be pressed, so nothing can be sent to the server by accident.
    expect(screen.queryByRole('button', { name: /Add friend|Message|More options/ })).not.toBeInTheDocument();
    // The same button goes back to the real page.
    await user.click(screen.getByRole('button', { name: 'Viewing as others' }));
    expect(screen.getByRole('link', { name: 'Edit profile' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Switch account/ })).toBeInTheDocument();
  });

  it('the Posts and Photos tabs show an empty text for new people', async () => {
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'Posts' }));
    expect(await screen.findByText('You have not posted anything yet. Share news or ask the community for help.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Photos' }));
    expect(await screen.findByText('No photos to show yet.')).toBeInTheDocument();
  });
});

describe('the checks strip (the trust ticks)', () => {
  it('shows only the checks that were made, each with its day', async () => {
    await openOwn();
    const strip = screen.getByRole('list', { name: 'Checks on this profile' });
    expect(within(strip).getAllByRole('listitem')).toHaveLength(1);
    expect(strip).toHaveTextContent('Phone');
    expect(strip).toHaveTextContent('Jan 1, 2026');
    expect(strip).not.toHaveTextContent('ID');
    expect(strip).not.toHaveTextContent('Work-ready');
  });

  it('shows a higher check when it was really passed', async () => {
    await openOwn({
      trust: [
        { level: 'phone', at: '2026-01-01T00:00:00.000Z' },
        { level: 'id', at: '2026-03-05T00:00:00.000Z' },
      ],
    });
    const strip = screen.getByRole('list', { name: 'Checks on this profile' });
    expect(within(strip).getAllByRole('listitem')).toHaveLength(2);
    expect(strip).toHaveTextContent('ID');
    expect(strip).toHaveTextContent('Mar 5, 2026');
  });

  it('"What do the ticks mean?" says what each check is, and is honest that a tick is no promise of a job', async () => {
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'What do the ticks mean?' }));
    const dialog = await screen.findByRole('dialog', { name: 'What the ticks mean' });
    expect(dialog).toHaveTextContent('A real phone number. It was checked when this person joined.');
    expect(dialog).toHaveTextContent('Never pay money to get a job.');
    expect(dialog).toHaveTextContent('does not promise a job');
  });

  it('is not drawn at all when there is no check (nothing is invented)', async () => {
    await openOwn({ trust: [] });
    expect(screen.queryByRole('list', { name: 'Checks on this profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'What do the ticks mean?' })).not.toBeInTheDocument();
  });
});

describe('"Open to work"', () => {
  it('shows a green line when the person is open to work now', async () => {
    await openOwn({ openToWork: { on: true, from: null, audience: 'employers' } });
    expect(screen.getByText('Open to work')).toBeInTheDocument();
  });

  it('shows the day when the person is free from a later day', async () => {
    await openOwn({ openToWork: { on: true, from: '2099-01-10', audience: 'everyone' } });
    expect(screen.getByText('Open to work from Jan 10, 2099')).toBeInTheDocument();
  });

  it('shows nothing when it is switched off or the server did not send it', async () => {
    await openOwn({ openToWork: { on: false, from: null, audience: 'nobody' } });
    expect(screen.queryByText(/Open to work/)).not.toBeInTheDocument();
  });
});

describe('the Work & CV tab', () => {
  it('on my own page: the CV card, my jobs and my training as buttons that edit them, and the two add buttons', async () => {
    const user = userEvent.setup();
    vi.mocked(profileApi.myWork).mockResolvedValue({ history: [JOB], training: [COURSE] });
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'Work & CV' }));
    const tab = await screen.findByRole('region', { name: 'Work & CV' });
    expect(await within(tab).findByRole('button', { name: 'Edit job: Dishwasher' })).toHaveTextContent('Pastelaria Sol');
    expect(within(tab).getByRole('button', { name: 'Edit: HACCP' })).toHaveTextContent('ACT Lisbon');
    expect(within(tab).getByRole('link', { name: 'Open my CV' })).toHaveAttribute('href', '/cv');
    expect(within(tab).getByRole('button', { name: 'Add a job' })).toBeInTheDocument();
    expect(within(tab).getByRole('button', { name: 'Add training or a licence' })).toBeInTheDocument();
    // My own work card comes from the "mine" call, never from the call for other people.
    expect(profileApi.myWork).toHaveBeenCalled();
    expect(profileApi.workOf).not.toHaveBeenCalled();
  });

  it('on my own page, an empty tab says what to add', async () => {
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'Work & CV' }));
    expect(await screen.findByText('Add the jobs you did before. Employers like to see them.')).toBeInTheDocument();
    expect(screen.getByText('Add a course or a licence, for example HACCP or a driving licence.')).toBeInTheDocument();
  });

  it('a friend sees the jobs as plain rows: no CV card and no add or edit buttons', async () => {
    const user = userEvent.setup();
    vi.mocked(profileApi.workOf).mockResolvedValue({ history: [{ ...JOB, confirmed: true }], training: [COURSE] });
    await openVisitor();
    await user.click(screen.getByRole('button', { name: 'Work & CV' }));
    const tab = await screen.findByRole('region', { name: 'Work & CV' });
    expect(await within(tab).findByText('Dishwasher')).toBeInTheDocument();
    expect(within(tab).getByText('Employer confirmed')).toBeInTheDocument();
    expect(within(tab).queryByRole('link', { name: 'Open my CV' })).not.toBeInTheDocument();
    expect(within(tab).queryByRole('button', { name: /Add a job|Add training|Edit job|Edit:/ })).not.toBeInTheDocument();
    expect(profileApi.workOf).toHaveBeenCalledWith('friend-0001');
  });

  it('a stranger with nothing to see has no Work & CV tab at all (and nothing is asked from the server)', async () => {
    await openVisitor({ relation: 'none', name: 'Sumaiya Akter' });
    expect(screen.queryByRole('button', { name: 'Work & CV' })).not.toBeInTheDocument();
    expect(profileApi.workOf).not.toHaveBeenCalled();
  });

  it('a stranger sees the tab only when the person opened the work card to everybody', async () => {
    await openVisitor({ relation: 'none', name: 'Shafiq Ahmed', trade: 'Farm worker', skills: ['Planting'] });
    expect(screen.getByRole('button', { name: 'Work & CV' })).toBeInTheDocument();
  });

  it('while I look at my page as others, I get the visitor tab: no CV card, no add buttons', async () => {
    const user = userEvent.setup();
    await openOwn();
    await user.click(screen.getByRole('button', { name: 'View as others' }));
    await user.click(screen.getByRole('button', { name: 'Work & CV' }));
    const tab = await screen.findByRole('region', { name: 'Work & CV' });
    expect(await within(tab).findByText('Nothing to show here yet.')).toBeInTheDocument();
    expect(within(tab).queryByRole('link', { name: 'Open my CV' })).not.toBeInTheDocument();
    expect(within(tab).queryByRole('button', { name: /Add a job|Add training/ })).not.toBeInTheDocument();
  });
});

describe("Somebody else's profile", () => {
  it('a friend sees the profile, but never the account switch, the edit button or anything about money', async () => {
    await openVisitor();
    expect(screen.queryByRole('button', { name: /Switch account/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Employer Panel/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Get verified/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Boost Your Profile / Service' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Full Name')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('PT Phone')).not.toBeInTheDocument();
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

  it('a stranger sees only the basic card and the phone check: no bio, no home district, no counts', async () => {
    await openVisitor({ relation: 'none', name: 'Sumaiya Akter', bio: 'My private bio', district: 'Sylhet', friendCount: 40 });
    expect(screen.queryByText('My private bio')).not.toBeInTheDocument();
    expect(screen.queryByText(/Sylhet/)).not.toBeInTheDocument();
    expect(screen.queryByText(/40 friends/)).not.toBeInTheDocument();
    expect(screen.getByText('You can see only the name, photo and city of Sumaiya Akter. Friends can see more.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add .*Sumaiya Akter|Add friend/ })).toBeInTheDocument();
    // The trust strip is for everybody (it is the part an employer looks at first).
    expect(screen.getByRole('list', { name: 'Checks on this profile' })).toHaveTextContent('Phone');
  });

  it('the phone number is never shown on a profile, whoever looks', async () => {
    await openVisitor();
    const overview = screen.getByRole('region', { name: 'Overview' });
    expect(within(overview).getByText(/private/i)).toBeInTheDocument();
    expect(overview.textContent).not.toMatch(/\+?\d[\d ]{6,}/);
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
