import type {
  Applicant,
  CompanyCheckKind,
  CompanyOverview,
  CompanyRequest,
  CompanyTrust,
  Cv,
  DocumentKind,
  Features,
  Job,
  JobRequirementsView,
  MyCompany,
  MyCompanyChecks,
  SharedBundle,
  SharedDocument,
} from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { companyApi, companyTrustApi, cvApi, jobsApi, profileApi, trustApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { errorText } from '@/lib/error-text';
import * as upload from '@/lib/upload';
import { paths } from '@/lib/paths';
import { Company } from '@/screens/company/Company';
import { Jobs } from '@/screens/jobs/Jobs';
import { loginAsMe, renderApp } from '@/test-utils';
import { CompanyChecks } from './CompanyChecks';
import { CompanyPage } from './CompanyPage';
import { CompanyPapers } from './CompanyPapers';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    profileApi: { ...actual.profileApi, features: vi.fn() },
    jobsApi: { list: vi.fn(), create: vi.fn(), setStatus: vi.fn(), remove: vi.fn(), questions: vi.fn(), answer: vi.fn(), ask: vi.fn(), removeQuestion: vi.fn(), apply: vi.fn(), contact: vi.fn() },
    companyApi: { mine: vi.fn(), create: vi.fn(), update: vi.fn(), overview: vi.fn(), applicants: vi.fn(), setApplicantStatus: vi.fn(), contactApplicant: vi.fn() },
    cvApi: { get: vi.fn(), put: vi.fn() },
    trustApi: { ...actual.trustApi, uploadPrivateFile: vi.fn(), jobRequirements: vi.fn(), setJobRequirements: vi.fn() },
    companyTrustApi: { checks: vi.fn(), submitCheck: vi.fn(), setKind: vi.fn(), ask: vi.fn(), asked: vi.fn(), withdraw: vi.fn(), shared: vi.fn(), viewLink: vi.fn(), privateView: vi.fn(), trustOf: vi.fn() },
  };
});
vi.mock('@/lib/upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/upload')>();
  return { ...actual, shrinkImage: vi.fn() };
});

const CHECKS_ON: Features = { verification: true, privateDocuments: true, companyChecks: true, references: true };
const PAPERS_ONLY: Features = { verification: false, privateDocuments: true, companyChecks: false, references: false };
const OFF: Features = { verification: false, privateDocuments: false, companyChecks: false, references: false };

const DAY0 = '2026-11-20T10:00:00.000Z';
const COMPANY: MyCompany = { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: true, city: 'Alentejo', about: 'A demo farm company.', nipc: '123456789', createdAt: '2026-12-01T10:00:00.000Z' };
const CV: Cv = { fullName: 'Rafi Ahmed', phone: '+351 912 345 678', legalStatus: 'NIF & NISS Ready', city: 'Lisbon', skills: 'Kitchen helper', updatedAt: '2026-12-01T10:00:00.000Z' };

/** A day like "2026-12-31" that is `n` days from today (UTC, like the app). */
function inDays(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const isoInDays = (n: number) => `${inDays(n)}T12:00:00.000Z`;

type Item = MyCompanyChecks['items'][number];
const item = (kind: CompanyCheckKind, over: Partial<Item> = {}): Item => ({ kind, status: 'missing', checkedAt: null, expiresAt: null, note: '', ...over });

function checks(over: Partial<MyCompanyChecks> = {}): MyCompanyChecks {
  return {
    kind: 'company',
    items: (['nipc', 'registry', 'tax', 'social_security', 'contact_person'] as const).map((k) => item(k)),
    complete: false,
    verified: false,
    suspended: false,
    licenceNo: null,
    ...over,
  };
}

function shared(over: Partial<SharedDocument> = {}): SharedDocument {
  return { shareId: 'share-000001', kind: 'residence_permit', status: 'checked', last3: null, validUntil: '2027-05-01', checkedAt: '2026-11-01T10:00:00.000Z', canView: true, numberShown: false, ...over };
}

function bundle(over: Partial<SharedBundle> = {}): SharedBundle {
  return {
    requestId: 'req-0000001',
    worker: { id: 'person-0003', name: 'Tanvir Hasan', avatarUrl: null },
    job: { id: 'job-0000001', title: 'Berry picker' },
    expiresAt: '2026-12-24T10:00:00.000Z',
    items: [shared()],
    ...over,
  };
}

function asked(over: Partial<CompanyRequest> = {}): CompanyRequest {
  return { id: 'req-0000009', status: 'pending', kinds: ['residence_permit', 'nif'], worker: { id: 'person-0003', name: 'Tanvir Hasan' }, job: { id: 'job-0000001', title: 'Berry picker' }, createdAt: '2026-12-02T10:00:00.000Z', ...over };
}

function trustOf(over: Partial<CompanyTrust> = {}): CompanyTrust {
  return { name: 'Demo Fresh Farms Lda', city: 'Alentejo', kind: 'company', verified: true, suspended: false, checks: [{ kind: 'nipc', at: DAY0 }], agency: null, ...over };
}

function job(over: Partial<Job> = {}): Job {
  return {
    id: 'job-0000001',
    company: { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: true },
    title: 'Berry picker',
    city: 'Alentejo',
    location: 'Near Odemira',
    category: 'agriculture',
    salary: '€1,000 / month',
    accommodation: 'shared',
    perks: [],
    language: '',
    status: 'active',
    questionCount: 0,
    applicantCount: 1,
    viewer: { isOwner: true, applied: false, applicationStatus: null },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function applicant(over: Partial<Applicant> = {}): Applicant {
  return {
    id: 'application-01',
    job: { id: 'job-0000001', title: 'Berry picker' },
    applicant: { id: 'person-0003', name: 'Tanvir Hasan', avatarUrl: null, city: 'Lisbon' },
    cv: { fullName: 'Tanvir Hasan', phone: '+351 912 345 678', legalStatus: 'NIF & NISS Ready', city: 'Lisbon', skills: 'Kitchen helper' },
    note: 'I can start next week.',
    status: 'new',
    createdAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

function overview(over: Partial<CompanyOverview> = {}): CompanyOverview {
  return { company: COMPANY, activeJobs: 1, applicants: 1, views: 10, jobs: [job()], ...over };
}

function needs(docs: DocumentKind[]): JobRequirementsView {
  return { requirements: { docs, portuguese: null }, mine: null };
}

const page = <T,>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor });
const jpg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const fileInputs = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]'));

let uploads = 0;

beforeEach(() => {
  uploads = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++uploads}`);
  URL.revokeObjectURL = vi.fn();
  for (const fn of [...Object.values(companyTrustApi), ...Object.values(companyApi), ...Object.values(jobsApi), cvApi.get, trustApi.jobRequirements, trustApi.uploadPrivateFile]) vi.mocked(fn).mockReset();
  vi.mocked(profileApi.features).mockReset().mockResolvedValue(CHECKS_ON);
  vi.mocked(upload.shrinkImage).mockReset().mockImplementation(async (file) => file);
  vi.mocked(trustApi.uploadPrivateFile).mockImplementation(async () => ({ id: `file-${String(++uploads).padStart(7, '0')}` }));
  vi.mocked(companyApi.mine).mockResolvedValue({ company: COMPANY });
  vi.mocked(companyApi.overview).mockResolvedValue(overview());
  vi.mocked(companyApi.applicants).mockResolvedValue(page([applicant()]));
  vi.mocked(jobsApi.questions).mockResolvedValue({ items: [] });
  vi.mocked(jobsApi.list).mockResolvedValue(page([job({ viewer: { isOwner: false, applied: false, applicationStatus: null }, applicantCount: null })]));
  vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
  vi.mocked(companyTrustApi.checks).mockResolvedValue(checks());
  vi.mocked(companyTrustApi.shared).mockResolvedValue({ items: [] });
  vi.mocked(companyTrustApi.asked).mockResolvedValue({ items: [] });
  vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs([]));
  useToast.getState().clear();
  loginAsMe();
});

/* ---------------- Company checks ---------------- */

async function openChecks() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(
    <Routes>
      <Route path="/company/checks" element={<CompanyChecks />} />
    </Routes>,
    '/company/checks',
  );
  return { user, ...view };
}

const card = (name: string) => screen.findByRole('region', { name });

describe('Company checks', () => {
  it('says "not open yet" while the switch is off, and asks the server for nothing', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(OFF);
    await openChecks();
    expect(await screen.findByText('Company checks are not open yet')).toBeInTheDocument();
    expect(companyTrustApi.checks).not.toHaveBeenCalled();
  });

  it('asks a person without a company to create the page first', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: null });
    await openChecks();
    expect(await screen.findByText('Create your company page first. Then you can send the checks here.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to my company' })).toHaveAttribute('href', paths.company);
    expect(companyTrustApi.checks).not.toHaveBeenCalled();
  });

  it('shows how many checks are done, the state of each one, its dates and the checker words as plain text', async () => {
    vi.mocked(companyTrustApi.checks).mockResolvedValue(
      checks({
        items: [
          item('nipc', { status: 'ok', checkedAt: '2026-11-20T10:00:00.000Z', expiresAt: '2027-11-20T10:00:00.000Z' }),
          item('registry', { status: 'pending' }),
          item('tax', { status: 'failed', note: '<b>The photo is blurry</b>' }),
          item('social_security'),
          item('contact_person', { status: 'expired', checkedAt: '2025-01-05T10:00:00.000Z', expiresAt: '2026-01-05T10:00:00.000Z' }),
        ],
      }),
    );
    await openChecks();
    expect(await screen.findByText('1 of 5 checks done')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '1 of 5 checks done' })).toHaveAttribute('aria-valuenow', '1');

    const nipc = within(await card('Company tax number (NIPC)'));
    expect(nipc.getByText('Checked')).toBeInTheDocument();
    expect(nipc.getByText('Checked on Nov 20, 2026')).toBeInTheDocument();
    expect(nipc.getByText('Good until Nov 20, 2027')).toBeInTheDocument();
    expect(nipc.queryByRole('button')).not.toBeInTheDocument();

    expect(within(await card('Commercial registry')).getByText('Waiting for a checker')).toBeInTheDocument();
    expect(within(await card('Commercial registry')).queryByRole('button')).not.toBeInTheDocument();

    const tax = within(await card('No tax debt'));
    expect(tax.getByText('Not accepted')).toBeInTheDocument();
    // The words of the checker are shown as text. Nothing in them becomes markup.
    expect(tax.getByText('Reason: <b>The photo is blurry</b>')).toBeInTheDocument();
    expect(tax.getByRole('button', { name: 'Send again' })).toBeInTheDocument();

    expect(within(await card('No Social Security debt')).getByText('Not sent yet')).toBeInTheDocument();
    expect(within(await card('No Social Security debt')).getByRole('button', { name: 'Send' })).toBeInTheDocument();

    const contact = within(await card('Owner or manager ID'));
    expect(contact.getByText('Ran out')).toBeInTheDocument();
    expect(contact.getByText('Checked on Jan 5, 2025')).toBeInTheDocument();
    expect(contact.getByRole('button', { name: 'Send a new one' })).toBeInTheDocument();
  });

  it('lets a check be sent again only when it ends within 14 days, so there is no gap', async () => {
    vi.mocked(companyTrustApi.checks).mockResolvedValue(
      checks({
        items: [
          item('nipc', { status: 'ok', checkedAt: DAY0, expiresAt: isoInDays(200) }),
          item('registry', { status: 'ok', checkedAt: DAY0, expiresAt: isoInDays(5) }),
          item('tax'),
          item('social_security'),
          item('contact_person'),
        ],
      }),
    );
    await openChecks();
    expect(within(await card('Company tax number (NIPC)')).queryByRole('button')).not.toBeInTheDocument();
    expect(within(await card('Commercial registry')).getByRole('button', { name: 'Send a new one' })).toBeInTheDocument();
  });

  it('shows the "under review" note and no send button for a suspended page', async () => {
    vi.mocked(companyTrustApi.checks).mockResolvedValue(checks({ suspended: true }));
    await openChecks();
    expect(await screen.findByText(/Our team is reviewing your page/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  });

  it('says so when every check is done', async () => {
    vi.mocked(companyTrustApi.checks).mockResolvedValue(
      checks({ items: (['nipc', 'registry', 'tax', 'social_security', 'contact_person'] as const).map((k) => item(k, { status: 'ok', checkedAt: DAY0, expiresAt: isoInDays(300) })), complete: true, verified: true }),
    );
    await openChecks();
    expect(await screen.findByText('5 of 5 checks done')).toBeInTheDocument();
    expect(screen.getByText('All checks are done. Your page shows "Verified".')).toBeInTheDocument();
  });

  describe('the NIPC check', () => {
    it('sends it in one tap when the company page has a NIPC', async () => {
      vi.mocked(companyTrustApi.submitCheck).mockResolvedValue(checks({ items: [item('nipc', { status: 'pending' }), item('registry'), item('tax'), item('social_security'), item('contact_person')] }));
      const { user } = await openChecks();
      const nipc = within(await card('Company tax number (NIPC)'));
      expect(nipc.getByText('Your NIPC: 123456789')).toBeInTheDocument();
      await user.click(nipc.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(companyTrustApi.submitCheck).toHaveBeenCalledWith({ kind: 'nipc' }));
      await waitFor(() => expect(useToast.getState().message).toBe('Sent. A checker will look soon.'));
      // The answer of the server replaces the list: the check now waits for a checker.
      expect(await within(await card('Company tax number (NIPC)')).findByText('Waiting for a checker')).toBeInTheDocument();
    });

    it('asks for the NIPC on the company page first when it is missing', async () => {
      vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, nipc: null } });
      await openChecks();
      const nipc = within(await card('Company tax number (NIPC)'));
      expect(await nipc.findByText('Add your NIPC on your company page first.')).toBeInTheDocument();
      expect(nipc.getByRole('link', { name: 'Add the NIPC' })).toHaveAttribute('href', paths.company);
      expect(nipc.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
    });
  });

  describe('the registry code', () => {
    it('puts the dashes in while typing, refuses a short code, then sends the full one', async () => {
      vi.mocked(companyTrustApi.submitCheck).mockResolvedValue(checks());
      const { user } = await openChecks();
      await user.click(within(await card('Commercial registry')).getByRole('button', { name: 'Send' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Registry code' }));
      const input = sheet.getByLabelText('Access code');
      await user.type(input, '12341234');
      expect(input).toHaveValue('1234-1234');
      await user.click(sheet.getByRole('button', { name: 'Send' }));
      expect(await sheet.findByText('Write the code like 1234-1234-1234.')).toBeInTheDocument();
      expect(companyTrustApi.submitCheck).not.toHaveBeenCalled();

      await user.type(input, '1234abcd');
      expect(input).toHaveValue('1234-1234-1234');
      await user.click(sheet.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(companyTrustApi.submitCheck).toHaveBeenCalledWith({ kind: 'registry', code: '1234-1234-1234' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(useToast.getState().message).toBe('Sent. A checker will look soon.');
    });

    it('keeps the sheet open and shows the reason when the server says no', async () => {
      const failure = new ApiError(409, 'already_pending', 'x');
      vi.mocked(companyTrustApi.submitCheck).mockRejectedValue(failure);
      const { user } = await openChecks();
      await user.click(within(await card('Commercial registry')).getByRole('button', { name: 'Send' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Registry code' }));
      await user.type(sheet.getByLabelText('Access code'), '123412341234');
      await user.click(sheet.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(useToast.getState().message).toBe(errorText(failure)));
      expect(screen.getByRole('dialog', { name: 'Registry code' })).toBeInTheDocument();
    });
  });

  describe('a paper (no tax debt, no Social Security debt)', () => {
    it('needs a photo and a last day from today up to 2 years, then locks the photo and sends it', async () => {
      vi.mocked(companyTrustApi.submitCheck).mockResolvedValue(checks());
      const { user } = await openChecks();
      await user.click(within(await card('No tax debt')).getByRole('button', { name: 'Send' }));
      const dialog = await screen.findByRole('dialog', { name: 'No tax debt' });
      const sheet = within(dialog);

      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      expect(await sheet.findByText('Add a photo of the paper.')).toBeInTheDocument();
      expect(sheet.getByText('Write the last day that is printed on the paper.')).toBeInTheDocument();
      expect(trustApi.uploadPrivateFile).not.toHaveBeenCalled();

      await user.upload(fileInputs(dialog)[0]!, jpg('tax.jpg'));
      await user.type(sheet.getByLabelText('Last day printed on the paper'), inDays(900));
      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      expect(await sheet.findByText('Write a day from today up to 2 years from now.')).toBeInTheDocument();
      expect(trustApi.uploadPrivateFile).not.toHaveBeenCalled();

      await user.clear(sheet.getByLabelText('Last day printed on the paper'));
      await user.type(sheet.getByLabelText('Last day printed on the paper'), inDays(60));
      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      await waitFor(() => expect(companyTrustApi.submitCheck).toHaveBeenCalledTimes(1));
      // The photo goes to the locked store for checks first, then only its id is sent with the check.
      expect(vi.mocked(trustApi.uploadPrivateFile).mock.calls.map((c) => c[0])).toEqual(['check']);
      expect(companyTrustApi.submitCheck).toHaveBeenCalledWith({ kind: 'tax', fileId: 'file-0000002', validUntil: inDays(60) });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('refuses a day in the past', async () => {
      const { user } = await openChecks();
      await user.click(within(await card('No Social Security debt')).getByRole('button', { name: 'Send' }));
      const dialog = await screen.findByRole('dialog', { name: 'No Social Security debt' });
      const sheet = within(dialog);
      await user.upload(fileInputs(dialog)[0]!, jpg('ss.jpg'));
      await user.type(sheet.getByLabelText('Last day printed on the paper'), inDays(-2));
      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      expect(await sheet.findByText('Write a day from today up to 2 years from now.')).toBeInTheDocument();
      expect(companyTrustApi.submitCheck).not.toHaveBeenCalled();
    });
  });

  describe('the owner or manager ID', () => {
    it('needs two different photos and a tick, uploads both for checking, then sends their ids', async () => {
      vi.mocked(companyTrustApi.submitCheck).mockResolvedValue(checks());
      const { user } = await openChecks();
      await user.click(within(await card('Owner or manager ID')).getByRole('button', { name: 'Send' }));
      const dialog = await screen.findByRole('dialog', { name: 'Owner or manager ID' });
      const sheet = within(dialog);

      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      expect(await sheet.findByText('Add your selfie.')).toBeInTheDocument();
      expect(sheet.getByText('Add a photo of the paper.')).toBeInTheDocument();
      expect(sheet.getByText('Please tick the box to continue.')).toBeInTheDocument();
      expect(trustApi.uploadPrivateFile).not.toHaveBeenCalled();

      const [selfie, paper] = fileInputs(dialog);
      expect(selfie).toHaveAttribute('capture', 'user');
      await user.upload(selfie!, jpg('me.jpg'));
      await user.upload(paper!, jpg('id.jpg'));
      await user.click(sheet.getByRole('checkbox', { name: /I agree that a trained checker/ }));
      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      await waitFor(() => expect(companyTrustApi.submitCheck).toHaveBeenCalledTimes(1));
      expect(vi.mocked(trustApi.uploadPrivateFile).mock.calls.map((c) => c[0])).toEqual(['check', 'check']);
      expect(companyTrustApi.submitCheck).toHaveBeenCalledWith({ kind: 'contact_person', selfieFileId: 'file-0000003', idFileId: 'file-0000004' });
    });
  });

  describe('an agency', () => {
    const agencyChecks = checks({
      kind: 'agency',
      items: [item('nipc'), item('registry'), item('tax'), item('social_security'), item('contact_person'), item('licence')],
    });

    it('also lists the licence, and validates its number before sending', async () => {
      vi.mocked(companyTrustApi.checks).mockResolvedValue(agencyChecks);
      vi.mocked(companyTrustApi.submitCheck).mockResolvedValue(agencyChecks);
      const { user } = await openChecks();
      expect(await screen.findByText('0 of 6 checks done')).toBeInTheDocument();
      await user.click(within(await card('Agency licence')).getByRole('button', { name: 'Send' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Agency licence' }));
      await user.type(sheet.getByLabelText('Licence number'), 'ab');
      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      expect(await sheet.findByText('Write the licence number (3 to 30 letters, numbers or - . /).')).toBeInTheDocument();
      expect(companyTrustApi.submitCheck).not.toHaveBeenCalled();

      await user.clear(sheet.getByLabelText('Licence number'));
      await user.type(sheet.getByLabelText('Licence number'), 'AL 1234/2026');
      await user.click(sheet.getByRole('button', { name: 'Send for checking' }));
      await waitFor(() => expect(companyTrustApi.submitCheck).toHaveBeenCalledWith({ kind: 'licence', licenceNo: 'AL 1234/2026' }));
    });
  });

  describe('company or agency', () => {
    it('asks before it changes the type of the page, and does nothing when the person says no', async () => {
      vi.mocked(companyTrustApi.setKind).mockResolvedValue(checks({ kind: 'agency' }));
      const { user } = await openChecks();
      const kind = within(await screen.findByRole('region', { name: 'Type of page' }));
      expect(kind.getByRole('button', { name: 'Company' })).toHaveAttribute('aria-pressed', 'true');
      await user.click(kind.getByRole('button', { name: 'Agency' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Change the type of page?' }));
      expect(dialog.getByText(/An agency must also show its licence/)).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(companyTrustApi.setKind).not.toHaveBeenCalled();

      await user.click(kind.getByRole('button', { name: 'Agency' }));
      await user.click(within(await screen.findByRole('dialog', { name: 'Change the type of page?' })).getByRole('button', { name: 'Change it' }));
      await waitFor(() => expect(companyTrustApi.setKind).toHaveBeenCalledWith('agency'));
      await waitFor(() => expect(useToast.getState().message).toBe('Saved.'));
    });

    it('does not ask anything when the person taps the type the page already has', async () => {
      const { user } = await openChecks();
      const kind = within(await screen.findByRole('region', { name: 'Type of page' }));
      await user.click(kind.getByRole('button', { name: 'Company' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

/* ---------------- Papers workers allowed ---------------- */

async function openCompanyPapers() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(
    <Routes>
      <Route path="/company/papers" element={<CompanyPapers />} />
    </Routes>,
    '/company/papers',
  );
  return { user, ...view };
}

describe('Papers workers allowed', () => {
  it('says "not open yet" while private papers are off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(OFF);
    await openCompanyPapers();
    expect(await screen.findByText('This is not open yet')).toBeInTheDocument();
    expect(companyTrustApi.shared).not.toHaveBeenCalled();
    expect(companyTrustApi.asked).not.toHaveBeenCalled();
  });

  it('asks a person without a company to create it first', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: null });
    await openCompanyPapers();
    expect(await screen.findByText('Create your company page first. Then you can send the checks here.')).toBeInTheDocument();
    expect(companyTrustApi.shared).not.toHaveBeenCalled();
  });

  it('tells a company without the tick that it cannot see papers, and points to the checks only when they are on', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, verified: false } });
    await openCompanyPapers();
    expect(await screen.findByText('Only a verified company can see papers. Finish your company checks first.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open company checks' })).toHaveAttribute('href', paths.companyChecks);
    // No "nobody allowed you yet" line: it would hide the real reason.
    expect(screen.queryByText('No worker has allowed you to look at papers yet.')).not.toBeInTheDocument();
  });

  it('does not point to the checks while they are off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(PAPERS_ONLY);
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, verified: false } });
    await openCompanyPapers();
    expect(await screen.findByText('Only a verified company can see papers. Finish your company checks first.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open company checks' })).not.toBeInTheDocument();
  });

  it('says so when no worker has allowed anything yet', async () => {
    await openCompanyPapers();
    expect(await screen.findByText('No worker has allowed you to look at papers yet.')).toBeInTheDocument();
    expect(screen.getByText('You have not asked anyone for papers yet.')).toBeInTheDocument();
  });

  it('lists what a worker allowed: the job, the end of the access, the state of each paper and what it shows', async () => {
    vi.mocked(companyTrustApi.shared).mockResolvedValue({
      items: [
        bundle({
          items: [
            shared(),
            shared({ shareId: 'share-000002', kind: 'nif', status: 'added', last3: '789', validUntil: null, checkedAt: null, numberShown: false }),
            shared({ shareId: 'share-000003', kind: 'niss', status: 'checked', last3: '321', validUntil: null, numberShown: true, canView: false }),
          ],
        }),
      ],
    });
    await openCompanyPapers();
    const worker = within(await screen.findByRole('region', { name: 'Tanvir Hasan' }));
    expect(worker.getByText('For the job: Berry picker')).toBeInTheDocument();
    expect(worker.getByText('You can look until Dec 24, 2026')).toBeInTheDocument();

    const permit = within(worker.getByRole('region', { name: 'Residence permit' }));
    expect(permit.getByText('Checked by us')).toBeInTheDocument();
    expect(permit.getByText('Checked on Nov 1, 2026')).toBeInTheDocument();
    expect(permit.getByText('Ends on May 1, 2027')).toBeInTheDocument();
    expect(permit.getByRole('button', { name: /Look at Residence permit/ })).toBeInTheDocument();

    // A number is shown as its last 3 characters unless the worker agreed to show it.
    const nif = within(worker.getByRole('region', { name: 'NIF (tax number)' }));
    expect(nif.getByText('Not checked by us')).toBeInTheDocument();
    expect(nif.getByText('Ends with 789')).toBeInTheDocument();
    expect(nif.getByText('Only the last 3 digits are shown.')).toBeInTheDocument();

    const niss = within(worker.getByRole('region', { name: 'NISS (social security number)' }));
    expect(niss.getByText('The worker agreed to show the number.')).toBeInTheDocument();
    expect(niss.getByText('There is no copy to look at.')).toBeInTheDocument();
    expect(niss.queryByRole('button')).not.toBeInTheDocument();
  });

  describe('looking at a paper', () => {
    async function look() {
      vi.mocked(companyTrustApi.shared).mockResolvedValue({ items: [bundle()] });
      vi.mocked(companyTrustApi.viewLink).mockResolvedValue({ token: 'tok-abcdef', expiresAt: isoInDays(1) });
      vi.mocked(companyTrustApi.privateView).mockResolvedValue(new Blob(['marked copy'], { type: 'image/png' }));
      const view = await openCompanyPapers();
      await view.user.click(await screen.findByRole('button', { name: /Look at Residence permit/ }));
      return view;
    }

    it('asks for a link and then for the marked copy, exactly once, and shows the copy with its rules', async () => {
      await look();
      const dialog = await screen.findByRole('dialog', { name: 'Residence permit' });
      const picture = within(dialog).getByRole('img', { name: 'Residence permit of Tanvir Hasan, marked with your company name and the date' });
      expect(picture).toHaveAttribute('src', 'blob:http://localhost/1');
      expect(picture).toHaveAttribute('draggable', 'false');
      expect(within(dialog).getByText(/Every look is written down, and the worker can read the list/)).toBeInTheDocument();
      expect(companyTrustApi.viewLink).toHaveBeenCalledTimes(1);
      expect(companyTrustApi.viewLink).toHaveBeenCalledWith('share-000001');
      expect(companyTrustApi.privateView).toHaveBeenCalledTimes(1);
      expect(companyTrustApi.privateView).toHaveBeenCalledWith('tok-abcdef');
    });

    it('gives the picture back when the sheet closes, and a new look needs a new tap', async () => {
      const { user } = await look();
      const dialog = await screen.findByRole('dialog', { name: 'Residence permit' });
      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
      expect(companyTrustApi.viewLink).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole('button', { name: /Look at Residence permit/ }));
      await screen.findByRole('dialog', { name: 'Residence permit' });
      expect(companyTrustApi.viewLink).toHaveBeenCalledTimes(2);
    });

    it('gives the picture back when the person leaves the screen with the copy open', async () => {
      const { unmount } = await look();
      await screen.findByRole('dialog', { name: 'Residence permit' });
      unmount();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
    });

    it('does not let the context menu of the picture open', async () => {
      const { user } = await look();
      const picture = await screen.findByRole('img', { name: /marked with your company name/ });
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      picture.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await user.keyboard('{Escape}');
    });

    it('shows the reason and opens nothing when the server refuses the look', async () => {
      const failure = new ApiError(403, 'forbidden', 'x');
      vi.mocked(companyTrustApi.shared).mockResolvedValue({ items: [bundle()] });
      vi.mocked(companyTrustApi.viewLink).mockRejectedValue(failure);
      const { user } = await openCompanyPapers();
      await user.click(await screen.findByRole('button', { name: /Look at Residence permit/ }));
      await waitFor(() => expect(useToast.getState().message).toBe(errorText(failure)));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(companyTrustApi.privateView).not.toHaveBeenCalled();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });
  });

  describe('requests the company sent', () => {
    it('lists them with the state, the papers and the day, and lets the company take back only a waiting one', async () => {
      vi.mocked(companyTrustApi.asked).mockResolvedValue({
        items: [
          asked(),
          asked({ id: 'req-0000010', status: 'allowed', kinds: ['nif'], worker: { id: 'person-0004', name: 'Sumon Mia' } }),
          asked({ id: 'req-0000011', status: 'declined', kinds: ['passport'], worker: { id: 'person-0005', name: 'Rina Akter' } }),
          asked({ id: 'req-0000012', status: 'withdrawn', kinds: ['niss'], worker: { id: 'person-0006', name: 'Jamal Uddin' } }),
        ],
      });
      await openCompanyPapers();
      const list = within(await screen.findByRole('region', { name: 'Requests you sent' }));
      const rows = await list.findAllByRole('listitem');
      expect(rows).toHaveLength(4);
      expect(within(rows[0]!).getByText('Waiting for the answer')).toBeInTheDocument();
      expect(within(rows[0]!).getByText('Asked for: Residence permit, NIF')).toBeInTheDocument();
      expect(within(rows[0]!).getByText('Asked on Dec 2, 2026')).toBeInTheDocument();
      expect(within(rows[1]!).getByText('Allowed')).toBeInTheDocument();
      expect(within(rows[2]!).getByText('Said no')).toBeInTheDocument();
      expect(within(rows[3]!).getByText('You took it back')).toBeInTheDocument();
      expect(list.getAllByRole('button', { name: /Take back/ })).toHaveLength(1);
    });

    it('asks before it takes a request back', async () => {
      vi.mocked(companyTrustApi.asked).mockResolvedValue({ items: [asked()] });
      vi.mocked(companyTrustApi.withdraw).mockResolvedValue({ ok: true });
      const { user } = await openCompanyPapers();
      await user.click(await screen.findByRole('button', { name: 'Take back – Tanvir Hasan' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Take back this request?' }));
      expect(dialog.getByText('The worker will not be able to answer it any more.')).toBeInTheDocument();
      await user.click(dialog.getByRole('button', { name: 'Take back' }));
      await waitFor(() => expect(companyTrustApi.withdraw).toHaveBeenCalledWith('req-0000009'));
      await waitFor(() => expect(useToast.getState().message).toBe('Request taken back.'));
    });
  });
});

/* ---------------- Ask for papers ---------------- */

async function openApplicants() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(
    <Routes>
      <Route path="/company" element={<Company />} />
    </Routes>,
    '/company',
  );
  return { user, ...view };
}

describe('Ask for papers', () => {
  it('has no button while private papers are off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(OFF);
    await openApplicants();
    expect(await screen.findByText('Tanvir Hasan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ask for papers/ })).not.toBeInTheDocument();
  });

  it('says that the job lists no papers, and sends nothing', async () => {
    const { user } = await openApplicants();
    await user.click(await screen.findByRole('button', { name: 'Ask for papers – Tanvir Hasan' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Ask Tanvir Hasan for papers' }));
    expect(await dialog.findByText(/This job does not list any papers/)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Send the request' })).not.toBeInTheDocument();
    expect(trustApi.jobRequirements).toHaveBeenCalledWith('job-0000001');
  });

  it('does not let a company without the tick ask', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, verified: false } });
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif']));
    const { user } = await openApplicants();
    await user.click(await screen.findByRole('button', { name: 'Ask for papers – Tanvir Hasan' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Ask Tanvir Hasan for papers' }));
    expect(await dialog.findByText('Only a verified company can ask for papers. Finish your company checks first.')).toBeInTheDocument();
    expect(dialog.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Send the request' })).not.toBeInTheDocument();
  });

  it('offers only the papers the job lists, needs one tick, and then sends the request', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif', 'residence_permit']));
    vi.mocked(companyTrustApi.ask).mockResolvedValue(asked());
    const { user } = await openApplicants();
    await user.click(await screen.findByRole('button', { name: 'Ask for papers – Tanvir Hasan' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Ask Tanvir Hasan for papers' }));
    await dialog.findByRole('checkbox', { name: 'Residence permit' });
    // Only the two papers of the job, in the order of the papers box.
    expect(dialog.getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(['Residence permit', 'NIF (tax number)']);

    await user.click(dialog.getByRole('button', { name: 'Send the request' }));
    expect(await dialog.findByText('Tick at least one paper.')).toBeInTheDocument();
    expect(companyTrustApi.ask).not.toHaveBeenCalled();

    await user.click(dialog.getByRole('checkbox', { name: 'NIF (tax number)' }));
    await user.click(dialog.getByRole('checkbox', { name: 'Residence permit' }));
    await user.click(dialog.getByRole('button', { name: 'Send the request' }));
    await waitFor(() => expect(companyTrustApi.ask).toHaveBeenCalledWith({ jobId: 'job-0000001', workerId: 'person-0003', kinds: ['residence_permit', 'nif'] }));
    await waitFor(() => expect(useToast.getState().message).toBe('Request sent. Tanvir Hasan will see it in the app.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the sheet open and shows the reason when the server refuses', async () => {
    const failure = new ApiError(409, 'request_open', 'x');
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif']));
    vi.mocked(companyTrustApi.ask).mockRejectedValue(failure);
    const { user } = await openApplicants();
    await user.click(await screen.findByRole('button', { name: 'Ask for papers – Tanvir Hasan' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Ask Tanvir Hasan for papers' }));
    await user.click(await dialog.findByRole('checkbox', { name: 'NIF (tax number)' }));
    await user.click(dialog.getByRole('button', { name: 'Send the request' }));
    await waitFor(() => expect(useToast.getState().message).toBe(errorText(failure)));
    expect(screen.getByRole('dialog', { name: 'Ask Tanvir Hasan for papers' })).toBeInTheDocument();
  });
});

/* ---------------- The page of a company ---------------- */

async function openPage(id = 'company-01') {
  return renderApp(
    <Routes>
      <Route path="/companies/:id" element={<CompanyPage />} />
    </Routes>,
    `/companies/${id}`,
  );
}

describe('The company page', () => {
  it('answers "does not exist" while company checks are off, and asks the server for nothing', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(PAPERS_ONLY);
    await openPage();
    expect(await screen.findByText('This page does not exist')).toBeInTheDocument();
    expect(companyTrustApi.trustOf).not.toHaveBeenCalled();
  });

  it('shows the name, the "Verified" tick, and each check with its day', async () => {
    vi.mocked(companyTrustApi.trustOf).mockResolvedValue(
      trustOf({ checks: [{ kind: 'nipc', at: '2026-11-20T10:00:00.000Z' }, { kind: 'tax', at: '2026-11-22T10:00:00.000Z' }] }),
    );
    await openPage();
    expect(await screen.findByRole('heading', { name: 'Demo Fresh Farms Lda', level: 2 })).toBeInTheDocument();
    expect(companyTrustApi.trustOf).toHaveBeenCalledWith('company-01');
    expect(screen.getByText('Verified company')).toBeInTheDocument();
    const list = within(screen.getByRole('region', { name: 'What we checked' }));
    expect(list.getByText('Company tax number (NIPC)')).toBeInTheDocument();
    expect(list.getByText('Checked on Nov 20, 2026')).toBeInTheDocument();
    expect(list.getByText('No tax debt')).toBeInTheDocument();
    expect(list.getByText('Checked on Nov 22, 2026')).toBeInTheDocument();
    expect(list.getByText(/A person of our team looks at each paper by hand/)).toBeInTheDocument();
    // A company has no agency block, and the report button is the plain one.
    expect(screen.queryByText('Workers pay: €0')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report this company' })).toHaveAttribute('href', paths.report('company', 'company-01'));
  });

  it('says so when no check is done yet and the company is not verified', async () => {
    vi.mocked(companyTrustApi.trustOf).mockResolvedValue(trustOf({ verified: false, checks: [] }));
    await openPage();
    expect(await screen.findByText('This company is not verified yet.')).toBeInTheDocument();
    expect(screen.getByText('No check is done yet.')).toBeInTheDocument();
    expect(screen.queryByText('Verified company')).not.toBeInTheDocument();
  });

  it('shows "under review" instead of the tick for a suspended page', async () => {
    vi.mocked(companyTrustApi.trustOf).mockResolvedValue(trustOf({ verified: false, suspended: true, checks: [] }));
    await openPage();
    expect(await screen.findByText('Our team is reviewing this page.')).toBeInTheDocument();
    expect(screen.queryByText('Verified company')).not.toBeInTheDocument();
  });

  it('shows an agency with its licence, the promise "workers pay €0", the counts and a "Report a fee" button', async () => {
    vi.mocked(companyTrustApi.trustOf).mockResolvedValue(
      trustOf({ kind: 'agency', checks: [{ kind: 'licence', at: DAY0 }], agency: { licenceNo: 'AL 1234/2026', workersPay: 0, placed: 1234, openComplaints: 2 } }),
    );
    await openPage();
    const box = within(await screen.findByRole('region', { name: 'About this agency' }));
    expect(screen.getByText('Agency')).toBeInTheDocument();
    expect(box.getByText('Licence number: AL 1234/2026')).toBeInTheDocument();
    expect(box.getByText('Workers pay: €0')).toBeInTheDocument();
    expect(box.getByText('People placed in a job: 1,234')).toBeInTheDocument();
    expect(box.getByText('Open fee complaints: 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report a fee' })).toHaveAttribute('href', paths.report('company', 'company-01'));
    expect(screen.queryByRole('link', { name: 'Report this company' })).not.toBeInTheDocument();
  });

  it('says that the licence is not checked when an agency has no good licence check', async () => {
    vi.mocked(companyTrustApi.trustOf).mockResolvedValue(trustOf({ kind: 'agency', verified: false, checks: [], agency: { licenceNo: null, workersPay: 0, placed: 0, openComplaints: 0 } }));
    await openPage();
    expect(await screen.findByText('The licence is not checked now.')).toBeInTheDocument();
    expect(screen.getByText('Workers pay: €0')).toBeInTheDocument();
  });

  it('shows the same "does not exist" card for a company that is not there', async () => {
    vi.mocked(companyTrustApi.trustOf).mockRejectedValue(new ApiError(404, 'not_found', 'x'));
    await openPage('company-99');
    expect(await screen.findByText('This page does not exist')).toBeInTheDocument();
    expect(screen.getByText('The company may have been removed.')).toBeInTheDocument();
  });
});

/* ---------------- On the company screen and on a job ---------------- */

describe('The trust card on the company screen', () => {
  it('shows nothing while every part is off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(OFF);
    await openApplicants();
    expect(await screen.findByText('Tanvir Hasan')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Trust and papers' })).not.toBeInTheDocument();
    expect(companyTrustApi.checks).not.toHaveBeenCalled();
  });

  it('links to the checks (with the progress), the papers and the page when every part is on', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, verified: false } });
    vi.mocked(companyTrustApi.checks).mockResolvedValue(checks({ items: [item('nipc', { status: 'ok', checkedAt: DAY0, expiresAt: isoInDays(300) }), item('registry'), item('tax')] }));
    await openApplicants();
    const box = within(await screen.findByRole('region', { name: 'Trust and papers' }));
    expect(await box.findByText('1 of 3 checks done')).toBeInTheDocument();
    expect(box.getByRole('link', { name: 'Company checks' })).toHaveAttribute('href', paths.companyChecks);
    expect(box.getByRole('link', { name: 'Papers workers allowed' })).toHaveAttribute('href', paths.companyPapers);
    expect(box.getByRole('link', { name: 'How workers see my page' })).toHaveAttribute('href', paths.companyPage('company-01'));
    // The old hint about the NIPC is replaced by the one that points to the checks.
    expect(screen.getByText(/finish the company checks below/)).toBeInTheDocument();
    expect(screen.queryByText(/add your NIPC. Our team checks it by hand/)).not.toBeInTheDocument();
  });

  it('shows only the papers link (no checks, no page) when only private papers are on', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(PAPERS_ONLY);
    await openApplicants();
    const box = within(await screen.findByRole('region', { name: 'Trust and papers' }));
    expect(box.getByRole('link', { name: 'Papers workers allowed' })).toBeInTheDocument();
    expect(box.queryByRole('link', { name: 'Company checks' })).not.toBeInTheDocument();
    expect(box.queryByRole('link', { name: 'How workers see my page' })).not.toBeInTheDocument();
    expect(companyTrustApi.checks).not.toHaveBeenCalled();
  });

  it('says that all checks are done when they are', async () => {
    vi.mocked(companyTrustApi.checks).mockResolvedValue(checks({ items: [item('nipc', { status: 'ok', checkedAt: DAY0, expiresAt: isoInDays(300) })], complete: true, verified: true }));
    await openApplicants();
    const box = within(await screen.findByRole('region', { name: 'Trust and papers' }));
    expect(await box.findByText('All checks are done. Your page shows "Verified".')).toBeInTheDocument();
  });
});

describe('The company name on a job', () => {
  async function openJobs() {
    await renderApp(
      <Routes>
        <Route path="/jobs" element={<Jobs />} />
      </Routes>,
      '/jobs',
    );
    return screen.findByRole('heading', { name: 'Berry picker' });
  }

  it('opens the company page when company checks are on', async () => {
    await openJobs();
    await waitFor(() => expect(screen.getByRole('link', { name: 'Demo Fresh Farms Lda' })).toHaveAttribute('href', paths.companyPage('company-01')));
  });

  it('is plain text while company checks are off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(PAPERS_ONLY);
    await openJobs();
    expect(screen.getByText('Demo Fresh Farms Lda')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Demo Fresh Farms Lda' })).not.toBeInTheDocument();
  });
});
