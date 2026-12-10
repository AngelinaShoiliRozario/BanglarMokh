import type { DocumentRequest, Features, LevelState, MyReferences, MyVerification, VaultDocument } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { profileApi, trustApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import * as upload from '@/lib/upload';
import { loginAsMe, renderApp } from '@/test-utils';
import { MyChecks } from './MyChecks';
import { MyPapers } from './MyPapers';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    profileApi: { ...actual.profileApi, features: vi.fn(), myWork: vi.fn() },
    trustApi: {
      ...actual.trustApi,
      uploadPrivateFile: vi.fn(),
      documents: vi.fn(),
      addDocument: vi.fn(),
      removeDocument: vi.fn(),
      renewDocument: vi.fn(),
      requests: vi.fn(),
      allow: vi.fn(),
      decline: vi.fn(),
      stop: vi.fn(),
      verification: vi.fn(),
      submitId: vi.fn(),
      submitWorkReady: vi.fn(),
      references: vi.fn(),
      askReference: vi.fn(),
      removeReference: vi.fn(),
    },
  };
});
vi.mock('@/lib/upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/upload')>();
  return { ...actual, shrinkImage: vi.fn() };
});

const ALL_ON: Features = { verification: true, privateDocuments: true, companyChecks: false, references: true };
const ALL_OFF: Features = { verification: false, privateDocuments: false, companyChecks: false, references: false };

const NONE: LevelState = { status: 'none', checkedAt: null, expiresAt: null, last3: null, note: null, renewing: false };
const DAY0 = '2026-03-01T10:00:00.000Z';

/** A day like "2026-12-31" that is `n` days from today (UTC, like the app). */
function inDays(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function verification(over: Partial<MyVerification> = {}): MyVerification {
  return {
    phone: { at: DAY0 },
    id: NONE,
    workReady: NONE,
    workReadyProgress: {
      done: 1,
      total: 4,
      items: [
        { key: 'id', done: true },
        { key: 'residence_permit', done: false },
        { key: 'nif', done: false },
        { key: 'niss', done: false },
      ],
    },
    references: { confirmed: 0, needed: 2 },
    permitEndsSoon: false,
    ...over,
  };
}

function doc(over: Partial<VaultDocument> = {}): VaultDocument {
  return { id: 'doc-0000001', kind: 'passport', status: 'added', last3: null, validUntil: null, hasFile: true, checkedAt: null, createdAt: DAY0, ...over };
}

function request(over: Partial<DocumentRequest> = {}): DocumentRequest {
  return {
    id: 'req-0000001',
    status: 'pending',
    kinds: ['residence_permit', 'nif'],
    company: { id: 'cmp-0000001', name: 'Pastelaria Sol', verified: true },
    job: { id: 'job-0000001', title: 'Kitchen helper' },
    createdAt: DAY0,
    answeredAt: null,
    shared: [],
    expiresAt: null,
    stoppedAt: null,
    views: [],
    ...over,
  };
}

const noReferences: MyReferences = { items: [], confirmed: 0, needed: 2 };
const jpg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

let uploads = 0;

beforeEach(() => {
  uploads = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++uploads}`);
  URL.revokeObjectURL = vi.fn();
  for (const fn of Object.values(trustApi)) if (vi.isMockFunction(fn)) fn.mockReset();
  vi.mocked(profileApi.features).mockReset().mockResolvedValue(ALL_ON);
  vi.mocked(profileApi.myWork).mockReset().mockResolvedValue({ history: [], training: [] });
  vi.mocked(upload.shrinkImage).mockReset().mockImplementation(async (file) => file);
  vi.mocked(trustApi.uploadPrivateFile).mockImplementation(async () => ({ id: `file-${String(++uploads).padStart(7, '0')}` }));
  vi.mocked(trustApi.verification).mockResolvedValue(verification());
  vi.mocked(trustApi.references).mockResolvedValue(noReferences);
  vi.mocked(trustApi.documents).mockResolvedValue({ items: [] });
  vi.mocked(trustApi.requests).mockResolvedValue({ items: [] });
  useToast.getState().clear();
  loginAsMe({ trust: [{ level: 'phone', at: DAY0 }] });
});

async function openChecks() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(
    <Routes>
      <Route path="/profile/verify" element={<MyChecks />} />
    </Routes>,
    '/profile/verify',
  );
  return { user, ...view };
}

async function openPapers() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(
    <Routes>
      <Route path="/profile/documents" element={<MyPapers />} />
    </Routes>,
    '/profile/documents',
  );
  return { user, ...view };
}

const fileInputs = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]'));

describe('My checks', () => {
  it('says "not open yet" while every switch is off, and asks for nothing else', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(ALL_OFF);
    await openChecks();
    expect(await screen.findByText('Checks are not open yet')).toBeInTheDocument();
    expect(trustApi.verification).not.toHaveBeenCalled();
    expect(trustApi.references).not.toHaveBeenCalled();
  });

  it('shows the phone tick with its date, the other levels, and the honest line about "Work-ready"', async () => {
    await openChecks();
    expect(await screen.findByRole('region', { name: 'Phone' })).toHaveTextContent('Checked on Mar 1, 2026');
    expect(await screen.findByRole('region', { name: 'ID check' })).toHaveTextContent('Not started');
    expect(await screen.findByRole('region', { name: 'Work-ready' })).toHaveTextContent('1 of 4 done');
    expect(await screen.findByRole('region', { name: 'References' })).toHaveTextContent('0 of 2 confirmed');
    expect(screen.getByText(/does not mean "allowed to work"/)).toBeInTheDocument();
    expect(screen.getByText(/It can never be bought/)).toBeInTheDocument();
  });

  it('only draws the parts that are on: references alone show no ID check and no Work-ready', async () => {
    vi.mocked(profileApi.features).mockResolvedValue({ ...ALL_OFF, references: true });
    await openChecks();
    await screen.findByRole('region', { name: 'References' });
    expect(screen.queryByRole('region', { name: 'ID check' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Work-ready' })).not.toBeInTheDocument();
    expect(trustApi.verification).not.toHaveBeenCalled();
  });

  describe('the ID check', () => {
    it('asks for the missing things first, then locks both photos in the private store and asks for the check', async () => {
      vi.mocked(trustApi.submitId).mockResolvedValue(verification({ id: { ...NONE, status: 'pending' } }));
      const { user } = await openChecks();
      await user.click(await screen.findByRole('button', { name: 'Start the ID check' }));
      const sheet = await screen.findByRole('dialog', { name: 'ID check' });

      await user.click(within(sheet).getByRole('button', { name: 'Send for checking' }));
      expect(within(sheet).getByText('Write the number from the paper (at least 4 letters or digits).')).toBeInTheDocument();
      expect(within(sheet).getByText('Add your selfie.')).toBeInTheDocument();
      expect(within(sheet).getByText('Add a photo of the paper.')).toBeInTheDocument();
      expect(within(sheet).getByText('Please tick the box to continue.')).toBeInTheDocument();
      expect(trustApi.uploadPrivateFile).not.toHaveBeenCalled();

      await user.click(within(sheet).getByRole('button', { name: 'Residence card' }));
      await user.type(within(sheet).getByLabelText('Number on the paper'), 'AB 123456');
      const [selfie, paper] = fileInputs(sheet);
      await user.upload(selfie!, jpg('me.jpg'));
      await user.upload(paper!, jpg('card.jpg'));
      expect(within(sheet).getAllByText('Photo chosen')).toHaveLength(2);
      await user.click(within(sheet).getByRole('checkbox', { name: /I agree that a trained checker/ }));
      await user.click(within(sheet).getByRole('button', { name: 'Send for checking' }));

      await waitFor(() => expect(trustApi.submitId).toHaveBeenCalledTimes(1));
      // Both photos go to the "check" box (never the public uploads), one after the other, before the request.
      expect(vi.mocked(trustApi.uploadPrivateFile).mock.calls.map((c) => c[0])).toEqual(['check', 'check']);
      const body = vi.mocked(trustApi.submitId).mock.calls[0]![0];
      expect(body).toEqual({ paper: 'residence_permit', number: 'AB 123456', selfieFileId: expect.stringMatching(/^file-/), idFileId: expect.stringMatching(/^file-/) });
      expect(body.selfieFileId).not.toBe(body.idFileId);
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'ID check' })).not.toBeInTheDocument());
      expect(useToast.getState().message).toBe('Sent. A checker will look soon.');
    });

    it('shows the checker\'s reason when it was not accepted, and lets the person send again', async () => {
      vi.mocked(trustApi.verification).mockResolvedValue(verification({ id: { ...NONE, status: 'rejected', note: 'The photo is blurry' } }));
      await openChecks();
      const card = await screen.findByRole('region', { name: 'ID check' });
      expect(card).toHaveTextContent('Not accepted');
      expect(card).toHaveTextContent('Reason: The photo is blurry');
      expect(within(card).getByRole('button', { name: 'Send again' })).toBeInTheDocument();
    });

    it('shows no button while a checker has not looked yet, and none after a tick was taken back', async () => {
      vi.mocked(trustApi.verification).mockResolvedValue(verification({ id: { ...NONE, status: 'pending' }, workReady: { ...NONE, status: 'revoked' } }));
      await openChecks();
      const id = await screen.findByRole('region', { name: 'ID check' });
      expect(id).toHaveTextContent('Waiting for a checker');
      expect(within(id).queryByRole('button')).not.toBeInTheDocument();
      const work = screen.getByRole('region', { name: 'Work-ready' });
      expect(work).toHaveTextContent('Taken back');
      expect(work).toHaveTextContent('Please contact us');
      expect(within(work).queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows the date of a good tick and no button', async () => {
      vi.mocked(trustApi.verification).mockResolvedValue(verification({ id: { ...NONE, status: 'approved', checkedAt: '2026-04-05T09:00:00.000Z' } }));
      await openChecks();
      const card = await screen.findByRole('region', { name: 'ID check' });
      expect(card).toHaveTextContent('Checked on Apr 5, 2026');
      expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('Work-ready', () => {
    const complete = { done: 4, total: 4, items: [{ key: 'id' as const, done: true }, { key: 'residence_permit' as const, done: true }, { key: 'nif' as const, done: true }, { key: 'niss' as const, done: true }] };

    it('leads to the papers while something is missing, and asks for the check when nothing is', async () => {
      vi.mocked(trustApi.submitWorkReady).mockResolvedValue(verification({ workReady: { ...NONE, status: 'pending' } }));
      vi.mocked(trustApi.verification).mockResolvedValue(verification());
      const first = await openChecks();
      const card = await screen.findByRole('region', { name: 'Work-ready' });
      expect(within(card).getByRole('link', { name: 'Add the missing papers' })).toHaveAttribute('href', '/profile/documents');
      expect(within(card).queryByRole('button', { name: 'Send for checking' })).not.toBeInTheDocument();
      first.unmount();

      vi.mocked(trustApi.verification).mockResolvedValue(verification({ workReadyProgress: complete }));
      const { user } = await openChecks();
      const ready = await screen.findByRole('region', { name: 'Work-ready' });
      expect(within(ready).getByRole('progressbar', { name: /4 of 4 done/ })).toHaveAttribute('aria-valuenow', '4');
      await user.click(within(ready).getByRole('button', { name: 'Send for checking' }));
      await waitFor(() => expect(trustApi.submitWorkReady).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(useToast.getState().message).toBe('Sent. A checker will look soon.'));
    });

    it('keeps a good tick while a renewal waits, and says so', async () => {
      vi.mocked(trustApi.verification).mockResolvedValue(
        verification({ workReadyProgress: complete, workReady: { ...NONE, status: 'approved', checkedAt: '2026-02-01T09:00:00.000Z', expiresAt: `${inDays(30)}T00:00:00.000Z`, renewing: true }, permitEndsSoon: true }),
      );
      await openChecks();
      const card = await screen.findByRole('region', { name: 'Work-ready' });
      expect(card).toHaveTextContent('Checked');
      expect(card).toHaveTextContent('Your tick still counts while the new check waits.');
      expect(within(card).queryByRole('button', { name: 'Send the new permit for checking' })).not.toBeInTheDocument();
    });

    it('warns when the permit ends soon and offers the two steps: the new permit, then the check', async () => {
      vi.mocked(trustApi.submitWorkReady).mockResolvedValue(verification());
      vi.mocked(trustApi.verification).mockResolvedValue(
        verification({ workReadyProgress: complete, workReady: { ...NONE, status: 'approved', checkedAt: '2026-02-01T09:00:00.000Z', expiresAt: `${inDays(40)}T00:00:00.000Z` }, permitEndsSoon: true }),
      );
      const { user } = await openChecks();
      const card = await screen.findByRole('region', { name: 'Work-ready' });
      expect(card).toHaveTextContent('Your residence permit ends soon');
      expect(within(card).getByRole('link', { name: 'Add the new permit' })).toHaveAttribute('href', '/profile/documents');
      await user.click(within(card).getByRole('button', { name: 'Send the new permit for checking' }));
      await waitFor(() => expect(trustApi.submitWorkReady).toHaveBeenCalledTimes(1));
    });

    it('shows the server\'s answer when the check cannot be sent', async () => {
      vi.mocked(trustApi.verification).mockResolvedValue(verification({ workReadyProgress: complete }));
      vi.mocked(trustApi.submitWorkReady).mockRejectedValue(new ApiError(409, 'check_pending', 'x'));
      const { user } = await openChecks();
      await user.click(await screen.findByRole('button', { name: 'Send for checking' }));
      await waitFor(() => expect(useToast.getState().message).toMatch(/A checker is looking at your papers now/));
    });
  });

  describe('references', () => {
    const job = { id: 'job-0000001', title: 'Dishwasher', employer: 'Pastelaria Sol', city: 'Lisbon', startMonth: '2024-03', endMonth: null, confirmed: false };

    it('lists the people who were asked, with their answer, and counts the confirmed ones', async () => {
      vi.mocked(trustApi.references).mockResolvedValue({
        confirmed: 1,
        needed: 2,
        items: [
          { id: 'ref-0000001', workId: job.id, employer: 'Pastelaria Sol', refereeName: 'Carlos Silva', status: 'confirmed', relation: 'manager', createdAt: DAY0, expiresAt: DAY0, confirmedAt: '2026-03-05T10:00:00.000Z' },
          { id: 'ref-0000002', workId: 'job-0000002', employer: 'Hotel Mar', refereeName: 'Ana Costa', status: 'sent', relation: null, createdAt: DAY0, expiresAt: `${inDays(9)}T10:00:00.000Z`, confirmedAt: null },
        ],
      });
      await openChecks();
      const card = await screen.findByRole('region', { name: 'References' });
      expect(card).toHaveTextContent('1 of 2 confirmed');
      expect(card).toHaveTextContent('Carlos Silva');
      expect(card).toHaveTextContent('Pastelaria Sol · Manager');
      expect(card).toHaveTextContent('Confirmed on Mar 5, 2026');
      expect(card).toHaveTextContent('Ana Costa');
      expect(card).toHaveTextContent('Waiting for the answer');
    });

    it('asks a person from a job: the job, the name, the country and the number are sent, and the number is not shown again', async () => {
      vi.mocked(profileApi.myWork).mockResolvedValue({ history: [job], training: [] });
      vi.mocked(trustApi.askReference).mockResolvedValue({ id: 'ref-0000009', workId: job.id, employer: job.employer, refereeName: 'Carlos Silva', status: 'sent', relation: null, createdAt: DAY0, expiresAt: DAY0, confirmedAt: null });
      const { user } = await openChecks();
      await user.click(await screen.findByRole('button', { name: 'Ask someone' }));
      const sheet = await screen.findByRole('dialog', { name: 'Ask for a reference' });

      await user.click(within(sheet).getByRole('button', { name: 'Send the message' }));
      expect(within(sheet).getByText('Choose a job.')).toBeInTheDocument();
      expect(within(sheet).getByText('Write the name (at least 2 letters).')).toBeInTheDocument();
      expect(within(sheet).getByText('Write the phone number.')).toBeInTheDocument();
      expect(trustApi.askReference).not.toHaveBeenCalled();

      await user.click(within(sheet).getByRole('radio', { name: /Dishwasher/ }));
      await user.type(within(sheet).getByLabelText('Name of the person'), 'Carlos Silva');
      await user.type(within(sheet).getByLabelText('Phone number'), '912 345 678');
      expect(within(sheet).getByText(/Family cannot be a reference/)).toBeInTheDocument();
      await user.click(within(sheet).getByRole('button', { name: 'Send the message' }));

      await waitFor(() => expect(trustApi.askReference).toHaveBeenCalledWith({ workId: job.id, refereeName: 'Carlos Silva', country: 'PT', number: '912 345 678' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ask for a reference' })).not.toBeInTheDocument());
    });

    it('does not offer a job that already has a request, or a company that already has one', async () => {
      vi.mocked(profileApi.myWork).mockResolvedValue({
        history: [job, { ...job, id: 'job-0000002', title: 'Cook', employer: ' pastelaria sol ' }, { ...job, id: 'job-0000003', title: 'Driver', employer: 'Transportes Lima' }],
        training: [],
      });
      vi.mocked(trustApi.references).mockResolvedValue({
        confirmed: 0,
        needed: 2,
        items: [{ id: 'ref-0000001', workId: job.id, employer: 'Pastelaria Sol', refereeName: 'Carlos Silva', status: 'sent', relation: null, createdAt: DAY0, expiresAt: `${inDays(5)}T10:00:00.000Z`, confirmedAt: null }],
      });
      const { user } = await openChecks();
      await user.click(await screen.findByRole('button', { name: 'Ask someone' }));
      const sheet = await screen.findByRole('dialog', { name: 'Ask for a reference' });
      expect(await within(sheet).findByRole('radio', { name: /Dishwasher/ })).toBeDisabled();
      expect(within(sheet).getByRole('radio', { name: /Cook/ })).toBeDisabled();
      expect(within(sheet).getByRole('radio', { name: /Driver/ })).toBeEnabled();
    });

    it('sends a person without a job to add one first', async () => {
      const { user } = await openChecks();
      await user.click(await screen.findByRole('button', { name: 'Ask someone' }));
      const sheet = await screen.findByRole('dialog', { name: 'Ask for a reference' });
      expect(await within(sheet).findByText(/Add a job to your work history first/)).toBeInTheDocument();
      expect(within(sheet).getByRole('link', { name: 'Add a job' })).toHaveAttribute('href', '/profile');
    });

    it('removes a reference after a question', async () => {
      vi.mocked(trustApi.references).mockResolvedValue({
        confirmed: 0,
        needed: 2,
        items: [{ id: 'ref-0000002', workId: 'job-0000002', employer: 'Hotel Mar', refereeName: 'Ana Costa', status: 'sent', relation: null, createdAt: DAY0, expiresAt: `${inDays(9)}T10:00:00.000Z`, confirmedAt: null }],
      });
      vi.mocked(trustApi.removeReference).mockResolvedValue({ ok: true });
      const { user } = await openChecks();
      await user.click(await screen.findByRole('button', { name: 'Remove reference: Ana Costa' }));
      const sheet = await screen.findByRole('dialog', { name: 'Remove this reference?' });
      expect(trustApi.removeReference).not.toHaveBeenCalled();
      await user.click(within(sheet).getByRole('button', { name: 'Remove' }));
      await waitFor(() => expect(trustApi.removeReference).toHaveBeenCalledWith('ref-0000002'));
    });
  });
});

describe('My papers', () => {
  it('says "not open yet" while the box is off, and loads nothing', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(ALL_OFF);
    await openPapers();
    expect(await screen.findByText('My papers are not open yet')).toBeInTheDocument();
    expect(trustApi.documents).not.toHaveBeenCalled();
    expect(trustApi.requests).not.toHaveBeenCalled();
  });

  it('shows a card for every kind of paper, the lock line, and the Work-ready progress', async () => {
    await openPapers();
    expect(await screen.findByText(/Only you can see it/)).toBeInTheDocument();
    await screen.findByRole('region', { name: 'Passport' });
    for (const name of ['Passport', 'Residence permit', 'NIF (tax number)', 'NISS (social security number)', 'Driving licence', 'Training certificate']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
    expect(await screen.findByRole('progressbar', { name: 'Work-ready: 1 of 4 done' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See my checks' })).toHaveAttribute('href', '/profile/verify');
    expect(within(screen.getByRole('region', { name: 'NIF (tax number)' })).getByText('Needed for Work-ready')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Passport' })).queryByText('Needed for Work-ready')).not.toBeInTheDocument();
  });

  describe('adding a paper', () => {
    it('checks the NIF number before anything is sent, and saves only the number (no photo)', async () => {
      vi.mocked(trustApi.addDocument).mockResolvedValue(doc({ kind: 'nif', last3: '789', hasFile: false }));
      const { user } = await openPapers();
      await user.click(within(await screen.findByRole('region', { name: 'NIF (tax number)' })).getByRole('button', { name: 'Add' }));
      const sheet = await screen.findByRole('dialog', { name: 'Add: NIF (tax number)' });

      await user.type(within(sheet).getByLabelText('Your NIF (9 digits)'), '123456780');
      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      expect(within(sheet).getByText('This NIF is not correct. Check the 9 digits.')).toBeInTheDocument();
      expect(trustApi.addDocument).not.toHaveBeenCalled();
      expect(fileInputs(sheet)).toHaveLength(0);

      await user.clear(within(sheet).getByLabelText('Your NIF (9 digits)'));
      await user.type(within(sheet).getByLabelText('Your NIF (9 digits)'), '123 456 789');
      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      await waitFor(() => expect(trustApi.addDocument).toHaveBeenCalledWith({ kind: 'nif', fileId: null, number: '123456789', validUntil: null }));
      expect(trustApi.uploadPrivateFile).not.toHaveBeenCalled();
    });

    it('checks the NISS number too', async () => {
      vi.mocked(trustApi.addDocument).mockResolvedValue(doc({ kind: 'niss', last3: '902', hasFile: false }));
      const { user } = await openPapers();
      await user.click(within(await screen.findByRole('region', { name: 'NISS (social security number)' })).getByRole('button', { name: 'Add' }));
      const sheet = await screen.findByRole('dialog', { name: 'Add: NISS (social security number)' });
      await user.type(within(sheet).getByLabelText('Your NISS (11 digits)'), '12345678901');
      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      expect(within(sheet).getByText('This NISS is not correct. Check the 11 digits.')).toBeInTheDocument();
      await user.clear(within(sheet).getByLabelText('Your NISS (11 digits)'));
      await user.type(within(sheet).getByLabelText('Your NISS (11 digits)'), '12345678902');
      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      await waitFor(() => expect(trustApi.addDocument).toHaveBeenCalledWith({ kind: 'niss', fileId: null, number: '12345678902', validUntil: null }));
    });

    it('needs a photo and the last day for a residence permit, locks the photo in the vault, then saves', async () => {
      vi.mocked(trustApi.addDocument).mockResolvedValue(doc({ kind: 'residence_permit', validUntil: inDays(400) }));
      const { user } = await openPapers();
      await user.click(within(await screen.findByRole('region', { name: 'Residence permit' })).getByRole('button', { name: 'Add' }));
      const sheet = await screen.findByRole('dialog', { name: 'Add: Residence permit' });

      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      expect(within(sheet).getByText('Add a photo of the paper.')).toBeInTheDocument();
      expect(within(sheet).getByText('Write the last day of the paper.')).toBeInTheDocument();
      expect(trustApi.uploadPrivateFile).not.toHaveBeenCalled();

      await user.upload(fileInputs(sheet)[0]!, jpg('permit.jpg'));
      await user.type(within(sheet).getByLabelText('Last day of the paper'), inDays(400));
      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      await waitFor(() => expect(trustApi.addDocument).toHaveBeenCalledTimes(1));
      expect(vi.mocked(trustApi.uploadPrivateFile).mock.calls.map((c) => c[0])).toEqual(['vault']);
      expect(vi.mocked(trustApi.addDocument).mock.calls[0]![0]).toEqual({ kind: 'residence_permit', fileId: expect.stringMatching(/^file-/), number: null, validUntil: inDays(400) });
    });

    it('shows the server\'s answer when the paper is already there', async () => {
      vi.mocked(trustApi.addDocument).mockRejectedValue(new ApiError(409, 'document_exists', 'x'));
      const { user } = await openPapers();
      await user.click(within(await screen.findByRole('region', { name: 'NIF (tax number)' })).getByRole('button', { name: 'Add' }));
      const sheet = await screen.findByRole('dialog', { name: 'Add: NIF (tax number)' });
      await user.type(within(sheet).getByLabelText('Your NIF (9 digits)'), '123456789');
      await user.click(within(sheet).getByRole('button', { name: 'Save in my box' }));
      await waitFor(() => expect(useToast.getState().message).toMatch(/You already added this paper/));
      expect(screen.getByRole('dialog', { name: 'Add: NIF (tax number)' })).toBeInTheDocument();
    });

    it('lets a person add many training certificates', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ id: 'doc-0000007', kind: 'training' }), doc({ id: 'doc-0000008', kind: 'training' })] });
      await openPapers();
      const card = await screen.findByRole('region', { name: 'Training certificate' });
      expect(within(card).getAllByText(/^Added on /)).toHaveLength(2);
      expect(within(card).getByRole('button', { name: 'Add another certificate' })).toBeInTheDocument();
    });
  });

  describe('what each paper says about itself', () => {
    it('shows the status, the last 3 digits, the check date and the end date, and warns when the permit ends soon', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({
        items: [
          doc({ id: 'doc-0000001', kind: 'residence_permit', status: 'checked', checkedAt: '2026-02-02T10:00:00.000Z', validUntil: inDays(30) }),
          doc({ id: 'doc-0000002', kind: 'nif', status: 'checked', last3: '789', hasFile: false, checkedAt: '2026-02-02T10:00:00.000Z' }),
          doc({ id: 'doc-0000003', kind: 'driving_licence', status: 'added', validUntil: inDays(900) }),
          doc({ id: 'doc-0000004', kind: 'passport', status: 'expired', validUntil: inDays(-20) }),
        ],
      });
      await openPapers();
      const permit = await screen.findByRole('region', { name: 'Residence permit' });
      expect(permit).toHaveTextContent('Checked');
      expect(permit).toHaveTextContent('Checked on Feb 2, 2026');
      expect(permit).toHaveTextContent('Ends in 30 days');
      expect(screen.getByRole('region', { name: 'NIF (tax number)' })).toHaveTextContent('Ends with 789');
      expect(screen.getByRole('region', { name: 'Driving licence' })).toHaveTextContent('Added');
      const passport = screen.getByRole('region', { name: 'Passport' });
      expect(passport).toHaveTextContent('Ran out');
      expect(passport).toHaveTextContent('Ended on');
    });

    it('does not offer "add a new one" for a NIF or a NISS (they have no photo and no end day)', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ kind: 'nif', last3: '789', hasFile: false })] });
      await openPapers();
      const nif = await screen.findByRole('region', { name: 'NIF (tax number)' });
      expect(within(nif).queryByRole('button', { name: 'Add a new one' })).not.toBeInTheDocument();
      expect(within(nif).getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    });
  });

  describe('replacing and removing', () => {
    it('replaces a permit with a new photo and a day that is not in the past', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ id: 'doc-0000001', kind: 'residence_permit', validUntil: inDays(20) })] });
      vi.mocked(trustApi.renewDocument).mockResolvedValue(doc({ id: 'doc-0000001', kind: 'residence_permit', validUntil: inDays(700) }));
      const { user } = await openPapers();
      await user.click(within(await screen.findByRole('region', { name: 'Residence permit' })).getByRole('button', { name: 'Add a new one' }));
      const sheet = await screen.findByRole('dialog', { name: 'New Residence permit' });
      expect(within(sheet).getByText(/The old photo is deleted for good/)).toBeInTheDocument();

      await user.type(within(sheet).getByLabelText('Last day of the paper'), inDays(-3));
      await user.upload(fileInputs(sheet)[0]!, jpg('new.jpg'));
      await user.click(within(sheet).getByRole('button', { name: 'Replace the paper' }));
      expect(within(sheet).getByText('Write a day that is today or later.')).toBeInTheDocument();
      expect(trustApi.renewDocument).not.toHaveBeenCalled();

      await user.clear(within(sheet).getByLabelText('Last day of the paper'));
      await user.type(within(sheet).getByLabelText('Last day of the paper'), inDays(700));
      await user.click(within(sheet).getByRole('button', { name: 'Replace the paper' }));
      await waitFor(() => expect(trustApi.renewDocument).toHaveBeenCalledTimes(1));
      expect(vi.mocked(trustApi.renewDocument).mock.calls[0]![0]).toBe('doc-0000001');
      expect(vi.mocked(trustApi.renewDocument).mock.calls[0]![1]).toEqual({ fileId: expect.stringMatching(/^file-/), validUntil: inDays(700) });
    });

    it('asks before removing, and warns that a Work-ready tick goes with the permit, NIF or NISS', async () => {
      vi.mocked(trustApi.verification).mockResolvedValue(verification({ workReady: { ...NONE, status: 'approved', checkedAt: DAY0 } }));
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ id: 'doc-0000002', kind: 'nif', last3: '789', hasFile: false }), doc({ id: 'doc-0000003', kind: 'passport' })] });
      vi.mocked(trustApi.removeDocument).mockResolvedValue({ ok: true });
      const { user } = await openPapers();

      await user.click(within(await screen.findByRole('region', { name: 'Passport' })).getByRole('button', { name: 'Remove' }));
      let sheet = await screen.findByRole('dialog', { name: 'Remove this paper?' });
      expect(within(sheet).queryByText(/Work-ready tick/)).not.toBeInTheDocument();
      await user.click(within(sheet).getByRole('button', { name: 'Cancel' }));
      expect(trustApi.removeDocument).not.toHaveBeenCalled();

      await user.click(within(screen.getByRole('region', { name: 'NIF (tax number)' })).getByRole('button', { name: 'Remove' }));
      sheet = await screen.findByRole('dialog', { name: 'Remove this paper?' });
      expect(within(sheet).getByText(/Your Work-ready tick is taken away too/)).toBeInTheDocument();
      await user.click(within(sheet).getByRole('button', { name: 'Remove' }));
      await waitFor(() => expect(trustApi.removeDocument).toHaveBeenCalledWith('doc-0000002'));
    });
  });

  describe('companies that ask to see papers', () => {
    it('says so when nobody asked', async () => {
      await openPapers();
      expect(await screen.findByText(/No requests yet/)).toBeInTheDocument();
    });

    it('puts a waiting request first, with the company, its tick, the job and what it asked for', async () => {
      vi.mocked(trustApi.requests).mockResolvedValue({ items: [request()] });
      await openPapers();
      const group = await screen.findByText('Waiting for your answer');
      const card = group.closest('div')!.querySelector('li')!;
      expect(card).toHaveTextContent('Pastelaria Sol');
      expect(card).toHaveTextContent('Verified company');
      expect(card).toHaveTextContent('For the job: Kitchen helper');
      expect(card).toHaveTextContent('Asked for: Residence permit, NIF');
    });

    it('"Not now" answers no', async () => {
      vi.mocked(trustApi.requests).mockResolvedValue({ items: [request()] });
      vi.mocked(trustApi.decline).mockResolvedValue(request({ status: 'declined', answeredAt: DAY0 }));
      const { user } = await openPapers();
      await user.click(await screen.findByRole('button', { name: 'Not now' }));
      await waitFor(() => expect(trustApi.decline).toHaveBeenCalledWith('req-0000001'));
    });

    it('"Allow" lets the person tick the papers, pick the days (14 is the normal choice) and show the numbers', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ id: 'doc-0000001', kind: 'residence_permit', validUntil: inDays(300) }), doc({ id: 'doc-0000002', kind: 'nif', last3: '789', hasFile: false })] });
      vi.mocked(trustApi.requests).mockResolvedValue({ items: [request()] });
      vi.mocked(trustApi.allow).mockResolvedValue(request({ status: 'allowed', answeredAt: DAY0, shared: ['nif'], expiresAt: `${inDays(30)}T10:00:00.000Z` }));
      const { user } = await openPapers();
      await user.click(await screen.findByRole('button', { name: 'Allow' }));
      const sheet = await screen.findByRole('dialog', { name: 'Share papers with Pastelaria Sol' });

      // Both papers are in the box, so both start ticked. The normal choice is 14 days.
      expect(within(sheet).getByRole('checkbox', { name: 'Residence permit' })).toBeChecked();
      expect(within(sheet).getByRole('checkbox', { name: 'NIF (tax number)' })).toBeChecked();
      expect(within(sheet).getByRole('button', { name: /14 days/ })).toHaveAttribute('aria-pressed', 'true');
      expect(within(sheet).getByText(/It cannot download the file/)).toBeInTheDocument();

      await user.click(within(sheet).getByRole('checkbox', { name: 'Residence permit' }));
      await user.click(within(sheet).getByRole('button', { name: /30 days/ }));
      await user.click(within(sheet).getByRole('switch', { name: 'Show the number' }));
      await user.click(within(sheet).getByRole('button', { name: 'Allow' }));

      await waitFor(() => expect(trustApi.allow).toHaveBeenCalledTimes(1));
      expect(vi.mocked(trustApi.allow).mock.calls[0]).toEqual(['req-0000001', { kinds: ['nif'], days: 30, showNumbers: true }]);
    });

    it('does not let a person allow a paper that is not in the box yet, and leads to adding it', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ id: 'doc-0000002', kind: 'nif', last3: '789', hasFile: false })] });
      vi.mocked(trustApi.requests).mockResolvedValue({ items: [request()] });
      const { user } = await openPapers();
      await user.click(await screen.findByRole('button', { name: 'Allow' }));
      const sheet = await screen.findByRole('dialog', { name: 'Share papers with Pastelaria Sol' });
      expect(within(sheet).queryByRole('checkbox', { name: 'Residence permit' })).not.toBeInTheDocument();
      expect(within(sheet).getByText('Not in your box yet: Residence permit')).toBeInTheDocument();
      await user.click(within(sheet).getByRole('button', { name: 'Add it to your box first' }));
      expect(await screen.findByRole('dialog', { name: 'Add: Residence permit' })).toBeInTheDocument();
    });

    it('does not send when no paper is ticked', async () => {
      vi.mocked(trustApi.documents).mockResolvedValue({ items: [doc({ id: 'doc-0000002', kind: 'nif', last3: '789', hasFile: false })] });
      vi.mocked(trustApi.requests).mockResolvedValue({ items: [request({ kinds: ['nif'] })] });
      const { user } = await openPapers();
      await user.click(await screen.findByRole('button', { name: 'Allow' }));
      const sheet = await screen.findByRole('dialog', { name: 'Share papers with Pastelaria Sol' });
      await user.click(within(sheet).getByRole('checkbox', { name: 'NIF (tax number)' }));
      await user.click(within(sheet).getByRole('button', { name: 'Allow' }));
      expect(within(sheet).getByText('Tick at least one paper.')).toBeInTheDocument();
      expect(trustApi.allow).not.toHaveBeenCalled();
    });

    it('shows what is shared now, until when, who looked, and stops it after a question', async () => {
      vi.mocked(trustApi.requests).mockResolvedValue({
        items: [request({ status: 'allowed', answeredAt: DAY0, shared: ['residence_permit'], expiresAt: `${inDays(10)}T10:00:00.000Z`, views: [{ kind: 'residence_permit', at: '2026-03-02T14:05:00.000Z' }] })],
      });
      vi.mocked(trustApi.stop).mockResolvedValue(request({ status: 'allowed', stoppedAt: DAY0 }));
      const { user } = await openPapers();
      const heading = await screen.findByText('Shared now');
      const card = heading.closest('div')!.querySelector('li')!;
      expect(card).toHaveTextContent('Sharing: Residence permit');
      expect(card).toHaveTextContent('They can look until');
      expect(card).toHaveTextContent(/Pastelaria Sol looked at Residence permit on Mar 2, 2026/);

      await user.click(within(card).getByRole('button', { name: 'Stop sharing' }));
      const sheet = await screen.findByRole('dialog', { name: 'Stop sharing now?' });
      expect(trustApi.stop).not.toHaveBeenCalled();
      await user.click(within(sheet).getByRole('button', { name: 'Stop sharing' }));
      await waitFor(() => expect(trustApi.stop).toHaveBeenCalledWith('req-0000001'));
    });

    it('puts answered and finished requests under "Earlier" with a plain line each, and no buttons', async () => {
      vi.mocked(trustApi.requests).mockResolvedValue({
        items: [
          request({ id: 'req-0000002', status: 'declined', answeredAt: '2026-03-03T10:00:00.000Z' }),
          request({ id: 'req-0000003', status: 'allowed', answeredAt: DAY0, shared: ['nif'], expiresAt: `${inDays(-2)}T10:00:00.000Z` }),
          request({ id: 'req-0000004', status: 'allowed', answeredAt: DAY0, shared: ['nif'], expiresAt: `${inDays(5)}T10:00:00.000Z`, stoppedAt: '2026-03-04T10:00:00.000Z' }),
          request({ id: 'req-0000005', status: 'withdrawn' }),
        ],
      });
      await openPapers();
      const heading = await screen.findByText('Earlier');
      const list = heading.closest('div')!;
      expect(list).toHaveTextContent('You said no on Mar 3, 2026.');
      expect(list).toHaveTextContent('The time ended on');
      expect(list).toHaveTextContent('You stopped sharing on Mar 4, 2026.');
      expect(list).toHaveTextContent('The company took the request back.');
      expect(within(list).queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByText('Shared now')).not.toBeInTheDocument();
    });
  });
});
