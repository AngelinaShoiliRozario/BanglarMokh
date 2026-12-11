import type { StaffAudit, StaffDetail, StaffQueueItem, StaffSession, StaffTeam } from '@banglarmokh/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { staffApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { renderApp } from '@/test-utils';
import { IDLE_MS, StaffScreen } from './StaffScreen';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, staffApi: { login: vi.fn(), logout: vi.fn(), queue: vi.fn(), item: vi.fn(), file: vi.fn(), decide: vi.fn(), revoke: vi.fn(), audit: vi.fn(), team: vi.fn() } };
});

const TOKEN = 'staff-token-'.padEnd(48, 'x');
const FAR = new Date(Date.now() + 8 * 3600_000).toISOString();

function session(over: Partial<StaffSession> = {}): StaffSession {
  return { token: TOKEN, expiresAt: FAR, name: 'maria', role: 'checker', ...over };
}

function queueItem(over: Partial<StaffQueueItem> = {}): StaffQueueItem {
  return { kind: 'verification', id: 'ver-00000001', what: 'id', subject: 'Rafi Ahmed', submittedAt: '2026-12-09T12:00:00.000Z', warnings: [], ...over };
}

function detail(over: Partial<StaffDetail> = {}): StaffDetail {
  return {
    kind: 'verification',
    id: 'ver-00000001',
    what: 'id',
    subject: { id: 'person-0001', name: 'Rafi Ahmed' },
    status: 'pending',
    last3: '789',
    reference: 'passport',
    accessCode: null,
    warnings: [],
    files: [
      { id: 'file-0000001', label: 'selfie' },
      { id: 'file-0000002', label: 'id_paper' },
    ],
    papers: [],
    submittedAt: '2026-12-09T12:00:00.000Z',
    ...over,
  };
}

const typed = { username: 'maria', password: 'a-long-password-1', code: '123456' };

beforeEach(() => {
  for (const fn of Object.values(staffApi)) vi.mocked(fn).mockReset();
  vi.mocked(staffApi.login).mockResolvedValue(session());
  vi.mocked(staffApi.logout).mockResolvedValue({ ok: true });
  vi.mocked(staffApi.queue).mockResolvedValue({ items: [queueItem()] });
  vi.mocked(staffApi.item).mockResolvedValue(detail());
  vi.mocked(staffApi.file).mockImplementation(async () => new Blob(['marked'], { type: 'image/jpeg' }));
  vi.mocked(staffApi.decide).mockResolvedValue({ ok: true });
  vi.mocked(staffApi.revoke).mockResolvedValue({ ok: true });
  vi.mocked(staffApi.audit).mockResolvedValue({ items: [] });
  vi.mocked(staffApi.team).mockResolvedValue({ items: [] });
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/staff-${++n}`);
  URL.revokeObjectURL = vi.fn();
  useToast.getState().clear();
});

afterEach(() => {
  vi.useRealTimers();
});

async function openStaff() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(
    <Routes>
      <Route path="/staff" element={<StaffScreen />} />
    </Routes>,
    '/staff',
  );
  return { user, ...view };
}

async function logIn(user: ReturnType<typeof userEvent.setup>, who: Partial<typeof typed> = {}) {
  const v = { ...typed, ...who };
  await user.type(await screen.findByLabelText('Name'), v.username);
  await user.type(screen.getByLabelText('Password'), v.password);
  await user.type(screen.getByLabelText(/Code from the authenticator app/), v.code);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

/** Logs in and waits for the list. */
async function openList(role: StaffSession['role'] = 'checker') {
  vi.mocked(staffApi.login).mockResolvedValue(session({ role }));
  const view = await openStaff();
  await logIn(view.user);
  await screen.findByRole('region', { name: 'Waiting for a decision' });
  return view;
}

describe('Team login', () => {
  it('asks for the name, the password and the 6-digit code, and keeps search engines away', async () => {
    await openStaff();
    expect(await screen.findByRole('heading', { level: 1, name: 'Team screen' })).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText(/Code from the authenticator app/)).toHaveAttribute('autocomplete', 'one-time-code');
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
    expect(staffApi.queue).not.toHaveBeenCalled();
  });

  it('sends nothing until the three boxes are filled in right, and keeps only digits in the code', async () => {
    const { user } = await openStaff();
    await user.click(await screen.findByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Write the name, the password and the 6 digits.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Code from the authenticator app/), '12ab34 56789');
    expect(screen.getByLabelText(/Code from the authenticator app/)).toHaveValue('123456');
    expect(staffApi.login).not.toHaveBeenCalled();
  });

  it('logs in and shows the list, the name and the role (a checker has no log and no team part)', async () => {
    await openList('checker');
    expect(staffApi.login).toHaveBeenCalledWith(typed);
    expect(screen.getByText('maria · Checker')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Team' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(staffApi.audit).not.toHaveBeenCalled();
    expect(staffApi.team).not.toHaveBeenCalled();
    // The queue is asked for with the token of the team, and nothing else.
    expect(staffApi.queue).toHaveBeenCalledWith(TOKEN);
  });

  it('keeps the token in memory only: nothing in the browser storage', async () => {
    await openList();
    const everything = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie;
    expect(everything).not.toContain(TOKEN);
    expect(everything).not.toContain(typed.password);
  });

  it.each([
    [401, 'The name, the password or the code is not right.'],
    [422, 'The name, the password or the code is not right.'],
    [429, 'Too many tries. Wait a little, then try again.'],
    [500, 'The server had a problem. Try again in a moment.'],
    [0, 'We could not reach the server. Check the connection and try again.'],
  ])('answers a failed login (%i) with one plain sentence, and empties the password and the code', async (status, text) => {
    vi.mocked(staffApi.login).mockRejectedValue(new ApiError(status, 'x', 'The name, the password or the code is not right'));
    const { user } = await openStaff();
    await logIn(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText(/Code from the authenticator app/)).toHaveValue('');
    expect(screen.getByLabelText('Name')).toHaveValue('maria');
  });
});

describe('The list', () => {
  it('shows what waits, who sent it, when, and the warnings', async () => {
    vi.mocked(staffApi.queue).mockResolvedValue({
      items: [
        queueItem({ warnings: ['same_number_elsewhere'] }),
        queueItem({ kind: 'company_check', id: 'chk-00000001', what: 'tax', subject: 'Mark Farm Lda', submittedAt: '2026-12-09T13:00:00.000Z' }),
      ],
    });
    await openList();
    const list = within(screen.getByRole('region', { name: 'Waiting for a decision' }));
    expect(await list.findByRole('button', { name: /ID check – Rafi Ahmed/ })).toHaveTextContent('The same number is on another account.');
    expect(list.getByRole('button', { name: /No tax debt paper – Mark Farm Lda/ })).toHaveTextContent('Sent 9 Dec 2026');
  });

  it('says so when nothing waits', async () => {
    vi.mocked(staffApi.queue).mockResolvedValue({ items: [] });
    await openList();
    expect(await screen.findByText('Nothing is waiting.')).toBeInTheDocument();
  });

  it('opens an item with the token, and the way back leads to the list', async () => {
    const { user } = await openList();
    await user.click(await screen.findByRole('button', { name: /ID check – Rafi Ahmed/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'ID check' })).toBeInTheDocument();
    expect(staffApi.item).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001');
    await user.click(screen.getByRole('button', { name: /Back to the list/ }));
    expect(await screen.findByRole('region', { name: 'Waiting for a decision' })).toBeInTheDocument();
  });
});

describe('One item', () => {
  async function openItem(over: Partial<StaffDetail> = {}, role: StaffSession['role'] = 'checker') {
    vi.mocked(staffApi.item).mockResolvedValue(detail(over));
    const view = await openList(role);
    await view.user.click(await screen.findByRole('button', { name: /ID check – Rafi Ahmed/ }));
    // The way back is always there once an item is open.
    await screen.findByRole('button', { name: /Back to the list/ });
    await screen.findByRole('heading', { level: 2 });
    return view;
  }

  it('shows the facts, the warnings and what the person typed, as plain text', async () => {
    await openItem({ warnings: ['same_number_elsewhere'], reference: '<b>passport</b>' });
    expect(screen.getByText('Rafi Ahmed')).toBeInTheDocument();
    expect(screen.getByText('The same number is on another account.')).toBeInTheDocument();
    const facts = within(screen.getByRole('region', { name: 'Facts' }));
    expect(facts.getByText('pending')).toBeInTheDocument();
    expect(facts.getByText('789')).toBeInTheDocument();
    expect(facts.getByText('Paper shown')).toBeInTheDocument();
    expect(facts.getByText('<b>passport</b>')).toBeInTheDocument();
    expect(document.querySelector('dd b')).toBeNull();
  });

  it('shows the registry access code and the papers of a Work-ready check', async () => {
    await openItem({
      kind: 'company_check',
      what: 'registry',
      accessCode: '1234-5678-9012',
      reference: null,
      files: [],
      papers: [{ kind: 'residence_permit', last3: null, validUntil: '2027-06-30', fileId: null }],
    });
    expect(screen.getByText('1234-5678-9012')).toBeInTheDocument();
    expect(screen.getByText(/Use it on the official site only/)).toBeInTheDocument();
    expect(screen.getByText('No photo (it may be deleted already).')).toBeInTheDocument();
    expect(screen.getByText(/residence_permit · ends 30 Jun 2027/)).toBeInTheDocument();
  });

  describe('the photos', () => {
    it('are not asked for until the checker taps, and each tap is one look', async () => {
      const { user } = await openItem();
      expect(staffApi.file).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Show photo: Selfie' }));
      expect(await screen.findByRole('img', { name: 'Selfie' })).toHaveAttribute('src', 'blob:http://localhost/staff-1');
      expect(staffApi.file).toHaveBeenCalledTimes(1);
      expect(staffApi.file).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001', 'file-0000001');
      expect(screen.getByText(/Every look is written in the log/)).toBeInTheDocument();
      // The other photo is still closed.
      expect(screen.getByRole('button', { name: 'Show photo: Photo of the ID paper' })).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: 'Photo of the ID paper' })).not.toBeInTheDocument();
    });

    it('give the address back when hidden, and when the checker leaves the item', async () => {
      const { user } = await openItem();
      await user.click(screen.getByRole('button', { name: 'Show photo: Selfie' }));
      await screen.findByRole('img', { name: 'Selfie' });
      await user.click(screen.getByRole('button', { name: 'Hide photo: Selfie' }));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/staff-1');
      expect(screen.queryByRole('img', { name: 'Selfie' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Show photo: Photo of the ID paper' }));
      await screen.findByRole('img', { name: 'Photo of the ID paper' });
      await user.click(screen.getByRole('button', { name: /Back to the list/ }));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/staff-2');
    });

    it('show the reason when the server cannot show a photo, and open nothing', async () => {
      vi.mocked(staffApi.file).mockRejectedValue(new ApiError(503, 'mark_unavailable', 'This photo cannot be shown right now'));
      const { user } = await openItem();
      await user.click(screen.getByRole('button', { name: 'Show photo: Selfie' }));
      await waitFor(() => expect(useToast.getState().message).toBe('This photo cannot be shown right now'));
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });
  });

  describe('the decision', () => {
    it('needs a choice before anything can be saved', async () => {
      await openItem();
      expect(screen.getByRole('button', { name: 'Save the decision' })).toBeDisabled();
    });

    it('approves an ID check with one tap and goes back to the list', async () => {
      const { user } = await openItem();
      await user.click(screen.getByRole('radio', { name: 'Approve' }));
      expect(screen.queryByLabelText('Last day on the paper')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      await waitFor(() => expect(staffApi.decide).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001', { decision: 'approve', validUntil: undefined, note: '' }));
      await waitFor(() => expect(useToast.getState().message).toBe('Saved.'));
      expect(await screen.findByRole('region', { name: 'Waiting for a decision' })).toBeInTheDocument();
    });

    it('needs the last day of the permit for a Work-ready approval, written by the checker', async () => {
      const { user } = await openItem({ what: 'work_ready', files: [], papers: [{ kind: 'residence_permit', last3: null, validUntil: '2027-06-30', fileId: null }] });
      await user.click(screen.getByRole('radio', { name: 'Approve' }));
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      expect(await screen.findByText('Write the last day of the paper.')).toBeInTheDocument();
      expect(staffApi.decide).not.toHaveBeenCalled();
      // The day is never filled in for the checker: it must be read from the paper.
      expect(screen.getByLabelText('Last day on the paper')).toHaveValue('');
      const day = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
      await user.type(screen.getByLabelText('Last day on the paper'), day);
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      await waitFor(() => expect(staffApi.decide).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001', { decision: 'approve', validUntil: day, note: '' }));
    });

    it('needs the last day for a tax paper of a company too', async () => {
      const { user } = await openItem({ kind: 'company_check', id: 'chk-00000001', what: 'tax', reference: '2027-01-15', files: [] });
      await user.click(screen.getByRole('radio', { name: 'Approve' }));
      expect(screen.getByLabelText('Last day on the paper')).toBeInTheDocument();
      // What the company wrote is shown, to compare with the paper.
      expect(screen.getByText('Last day that the company wrote')).toBeInTheDocument();
      expect(screen.getByText('2027-01-15')).toBeInTheDocument();
    });

    it('needs a reason when it refuses, and sends it trimmed and without a day', async () => {
      const { user } = await openItem();
      await user.click(screen.getByRole('radio', { name: 'Refuse' }));
      await user.type(screen.getByLabelText('Reason (the person reads this)'), 'ab');
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      expect(await screen.findByText('Write a reason (at least 3 letters).')).toBeInTheDocument();
      expect(staffApi.decide).not.toHaveBeenCalled();
      await user.clear(screen.getByLabelText('Reason (the person reads this)'));
      await user.type(screen.getByLabelText('Reason (the person reads this)'), '  The selfie is too dark  ');
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      await waitFor(() => expect(staffApi.decide).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001', { decision: 'reject', validUntil: undefined, note: 'The selfie is too dark' }));
    });

    it('says that someone decided before (409) and leads back to the list', async () => {
      vi.mocked(staffApi.decide).mockRejectedValue(new ApiError(409, 'already_decided', 'This one was already decided'));
      const { user } = await openItem();
      await user.click(screen.getByRole('radio', { name: 'Approve' }));
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      expect(await screen.findByText('Someone already decided this one. Go back to the list.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Back to the list' }));
      expect(await screen.findByRole('region', { name: 'Waiting for a decision' })).toBeInTheDocument();
    });

    it('shows the words of the server for any other problem, and keeps the form', async () => {
      vi.mocked(staffApi.decide).mockRejectedValue(new ApiError(422, 'not_ready', 'The papers are not all there'));
      const { user } = await openItem();
      await user.click(screen.getByRole('radio', { name: 'Approve' }));
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      expect(await screen.findByText('The papers are not all there')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save the decision' })).toBeEnabled();
    });

    it('has no decision for an item that was decided already', async () => {
      await openItem({ status: 'rejected' });
      expect(screen.queryByRole('form', { name: 'Your decision' })).not.toBeInTheDocument();
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    });

    it('asks an admin about a suspended page in its own words, and sends no reason', async () => {
      const { user } = await openItem({ kind: 'suspension', id: 'cmp-00000001', what: 'suspension', status: 'suspended', last3: null, reference: '2', files: [], warnings: ['fee_reports'] }, 'admin');
      expect(screen.getByText('Workers reported that this agency asked for money.')).toBeInTheDocument();
      expect(screen.getByText('Open fee reports')).toBeInTheDocument();
      await user.click(screen.getByRole('radio', { name: 'Keep it suspended' }));
      expect(screen.queryByLabelText('Reason (the person reads this)')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save the decision' }));
      await waitFor(() => expect(staffApi.decide).toHaveBeenCalledWith(TOKEN, 'suspension', 'cmp-00000001', { decision: 'reject', validUntil: undefined, note: '' }));
    });
  });

  describe('taking a tick back', () => {
    it('is only for an admin, and only for a tick that is given', async () => {
      await openItem({ status: 'approved' }, 'checker');
      expect(screen.queryByRole('button', { name: 'Take this back' })).not.toBeInTheDocument();
    });

    it('is not offered for an item that waits', async () => {
      await openItem({ status: 'pending' }, 'admin');
      expect(screen.queryByRole('button', { name: 'Take this back' })).not.toBeInTheDocument();
    });

    it('asks for a reason of 5 letters, then takes the tick back', async () => {
      const { user } = await openItem({ status: 'approved' }, 'admin');
      await user.click(screen.getByRole('button', { name: 'Take this back' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Take this back?' }));
      expect(dialog.getByText(/The tick goes at once/)).toBeInTheDocument();
      await user.type(dialog.getByLabelText('Why (the team reads this)'), 'abc');
      await user.click(dialog.getByRole('button', { name: 'Take it back' }));
      expect(await dialog.findByText('Write why (at least 5 letters).')).toBeInTheDocument();
      expect(staffApi.revoke).not.toHaveBeenCalled();
      await user.type(dialog.getByLabelText('Why (the team reads this)'), 'de the photo was not of this person');
      await user.click(dialog.getByRole('button', { name: 'Take it back' }));
      await waitFor(() => expect(staffApi.revoke).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001', { note: 'abcde the photo was not of this person' }));
      await waitFor(() => expect(useToast.getState().message).toBe('Taken back.'));
    });

    it('is offered for a company check that is "ok" too', async () => {
      await openItem({ kind: 'company_check', id: 'chk-00000001', what: 'nipc', status: 'ok', files: [], reference: '123456789' }, 'admin');
      expect(screen.getByRole('button', { name: 'Take this back' })).toBeInTheDocument();
    });
  });
});

describe('The part for admins', () => {
  it('shows the log with plain words, and opens an item from an entry that is about an item', async () => {
    vi.mocked(staffApi.audit).mockResolvedValue({
      items: [
        { at: '2026-12-10T10:00:00.000Z', staff: 'maria', action: 'approve', subjectType: 'verification', subjectId: 'ver-00000001-abcdef' },
        { at: '2026-12-10T09:00:00.000Z', staff: 'joao', action: 'login', subjectType: 'staff', subjectId: 'stf-00000001-abcdef' },
      ] satisfies StaffAudit['items'],
    });
    const { user } = await openList('admin');
    await user.click(screen.getByRole('button', { name: 'Log' }));
    const log = within(await screen.findByRole('region', { name: 'What the team did' }));
    const rows = await log.findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Approved');
    expect(rows[0]).toHaveTextContent('maria');
    expect(rows[0]).toHaveTextContent('person check · ver-0000');
    expect(rows[1]).toHaveTextContent('Logged in');
    // Only an entry about an item can be opened.
    expect(log.getAllByRole('button', { name: /Open the item/ })).toHaveLength(1);
    await user.click(log.getByRole('button', { name: /Open the item/ }));
    await waitFor(() => expect(staffApi.item).toHaveBeenCalledWith(TOKEN, 'verification', 'ver-00000001-abcdef'));
  });

  it('shows the accounts of the team with their role, whether they are turned off, and the last login', async () => {
    vi.mocked(staffApi.team).mockResolvedValue({
      items: [
        { username: 'maria', role: 'admin', disabled: false, lastLoginAt: '2026-12-10T10:00:00.000Z', createdAt: '2026-11-01T10:00:00.000Z' },
        { username: 'joao', role: 'checker', disabled: true, lastLoginAt: null, createdAt: '2026-11-02T10:00:00.000Z' },
      ] satisfies StaffTeam['items'],
    });
    const { user } = await openList('admin');
    await user.click(screen.getByRole('button', { name: 'Team' }));
    const team = within(await screen.findByRole('region', { name: 'Accounts' }));
    const rows = await team.findAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('maria');
    expect(rows[0]).toHaveTextContent('Admin');
    expect(rows[0]).toHaveTextContent('Last login: 10 Dec 2026');
    expect(rows[1]).toHaveTextContent('Turned off');
    expect(rows[1]).toHaveTextContent('Last login: never');
    expect(team.getByText(/npm run staff:disable/)).toBeInTheDocument();
  });
});

describe('The session', () => {
  it('log out tells the server, forgets everything and shows the login again, with the data gone', async () => {
    const { user } = await openList();
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(staffApi.logout).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByLabelText('Password')).toHaveValue('');
    expect(screen.queryByText('Rafi Ahmed')).not.toBeInTheDocument();
    expect(screen.queryByText(/session ended/)).not.toBeInTheDocument();
  });

  it('goes back to the login when the server says the token is over (401), without calling log out', async () => {
    vi.mocked(staffApi.queue).mockRejectedValue(new ApiError(401, 'unauthorized', 'x'));
    const user = userEvent.setup();
    await renderApp(
      <Routes>
        <Route path="/staff" element={<StaffScreen />} />
      </Routes>,
      '/staff',
    );
    await logIn(user);
    expect(await screen.findByText('Your session ended. Please log in again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(staffApi.logout).not.toHaveBeenCalled();
  });

  it('ends at the time the server gave', async () => {
    vi.mocked(staffApi.login).mockResolvedValue(session({ expiresAt: new Date(Date.now() - 1000).toISOString() }));
    const { user } = await openStaff();
    await logIn(user);
    expect(await screen.findByText('Your session ended. Please log in again.')).toBeInTheDocument();
  });

  it('logs the person out after 15 minutes of nothing, on the server too', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = await openList();
    expect(staffApi.logout).not.toHaveBeenCalled();
    // A tap restarts the time.
    await act(async () => {
      vi.advanceTimersByTime(IDLE_MS - 60_000);
    });
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => {
      vi.advanceTimersByTime(IDLE_MS - 60_000);
    });
    expect(staffApi.logout).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    await waitFor(() => expect(staffApi.logout).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByText('You were logged out because nothing happened for 15 minutes.')).toBeInTheDocument();
  });
});
