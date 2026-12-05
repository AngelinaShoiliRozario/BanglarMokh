import type { Applicant, CompanyOverview, Job, JobQuestion, MyCompany } from '@banglarmokh/contracts';
import { isValidPtTaxId } from '@banglarmokh/contracts/constants';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { companyApi, jobsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { loginAsMe, renderApp } from '@/test-utils';
import { Company } from './Company';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    companyApi: { mine: vi.fn(), create: vi.fn(), update: vi.fn(), overview: vi.fn(), applicants: vi.fn(), setApplicantStatus: vi.fn(), contactApplicant: vi.fn() },
    jobsApi: { list: vi.fn(), create: vi.fn(), setStatus: vi.fn(), remove: vi.fn(), questions: vi.fn(), answer: vi.fn(), ask: vi.fn(), removeQuestion: vi.fn(), apply: vi.fn(), contact: vi.fn() },
  };
});

/** A made-up tax number that passes the check-digit rule. It belongs to nobody we know of. */
const VALID_NIPC = String([...Array(1000).keys()].map((i) => 500_000_000 + i).find((n) => isValidPtTaxId(String(n))));

const COMPANY: MyCompany = { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: false, city: 'Alentejo', about: 'A demo farm company.', nipc: null, createdAt: '2026-12-01T10:00:00.000Z' };

function job(over: Partial<Job> = {}): Job {
  return {
    id: 'job-0000001',
    company: { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: false },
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

function overview(over: Partial<CompanyOverview> = {}): CompanyOverview {
  return {
    company: COMPANY,
    activeJobs: 2,
    applicants: 1,
    views: 1240,
    jobs: [job(), job({ id: 'job-0000002', title: 'Greenhouse worker', status: 'closed', applicantCount: 3, questionCount: 1 })],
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

const page = <T,>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor });

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

async function openCompany() {
  return renderApp(
    <Routes>
      <Route path="/company" element={<Company />} />
      <Route path="/chats/:id" element={<Where />} />
    </Routes>,
    '/company',
  );
}

beforeEach(() => {
  for (const fn of [...Object.values(companyApi), ...Object.values(jobsApi)]) vi.mocked(fn).mockReset();
  vi.mocked(companyApi.mine).mockResolvedValue({ company: COMPANY });
  vi.mocked(companyApi.overview).mockResolvedValue(overview());
  vi.mocked(companyApi.applicants).mockResolvedValue(page([applicant()]));
  vi.mocked(jobsApi.questions).mockResolvedValue({ items: [] });
  useToast.getState().clear();
  loginAsMe();
});

describe('Employer portal: the company', () => {
  it('shows a loading state first', async () => {
    await openCompany();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    await screen.findByText('Demo Fresh Farms Lda');
  });

  it('shows an error with a retry button when the company cannot be loaded', async () => {
    const user = userEvent.setup();
    vi.mocked(companyApi.mine).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await openCompany();
    await user.click(await screen.findByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByText('Demo Fresh Farms Lda')).toBeInTheDocument();
  });

  it('a company that is not verified says so, and explains how to get the tick (it cannot be bought)', async () => {
    await openCompany();
    expect(await screen.findByText('NIPC: not added yet • Not verified yet')).toBeInTheDocument();
    expect(screen.getByText(/The tick cannot be bought/)).toBeInTheDocument();
    expect(screen.getByText('Employer & Recruitment Portal • Alentejo')).toBeInTheDocument();
  });

  it('a verified company shows its NIPC and no "how to verify" note', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, verified: true, nipc: VALID_NIPC } });
    await openCompany();
    expect(await screen.findByText(`NIPC: ${VALID_NIPC} • Verified`)).toBeInTheDocument();
    expect(screen.queryByText(/The tick cannot be bought/)).not.toBeInTheDocument();
  });

  it('shows the three numbers with Latin digits and a thousands separator', async () => {
    await openCompany();
    expect(await screen.findByText('1,240')).toBeInTheDocument();
    expect(screen.getByText('Active Jobs')).toBeInTheDocument();
    expect(screen.getByText('Applicants')).toBeInTheDocument();
    expect(screen.getByText('Job Views')).toBeInTheDocument();
  });

  it('"Boost Job" opens the "coming soon" sheet, where nothing can be paid', async () => {
    const user = userEvent.setup();
    await openCompany();
    await user.click(await screen.findByRole('button', { name: /Boost Job/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /^Pay / })).toBeDisabled();
    expect(dialog.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });
});

describe('Create company (a person without a company)', () => {
  beforeEach(() => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: null });
  });

  it('asks for a name before the company can be created', async () => {
    const user = userEvent.setup();
    await openCompany();
    const create = await screen.findByRole('button', { name: 'Create company' });
    expect(create).toBeDisabled();
    await user.type(screen.getByLabelText('Company name'), 'S');
    expect(create).toBeDisabled();
    await user.type(screen.getByLabelText('Company name'), 'unset Kitchen Lda');
    expect(create).toBeEnabled();
  });

  it('refuses a tax number with a wrong check digit and says why', async () => {
    const user = userEvent.setup();
    await openCompany();
    await user.type(await screen.findByLabelText('Company name'), 'Sunset Kitchen Lda');
    await user.type(screen.getByLabelText('NIPC (optional)'), '123456788');
    expect(screen.getByRole('alert')).toHaveTextContent('This NIPC is not valid. It has 9 digits.');
    expect(screen.getByLabelText('NIPC (optional)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Create company' })).toBeDisabled();
  });

  it('creates the company with trimmed texts; a tax number with spaces is sent as digits only', async () => {
    const user = userEvent.setup();
    vi.mocked(companyApi.create).mockResolvedValue({ ...COMPANY, name: 'Sunset Kitchen Lda' });
    await openCompany();
    await user.type(await screen.findByLabelText('Company name'), '  Sunset Kitchen Lda  ');
    await user.selectOptions(screen.getByLabelText('City'), 'Algarve');
    await user.type(screen.getByLabelText('About the company (optional)'), '  A small restaurant.  ');
    await user.type(screen.getByLabelText('NIPC (optional)'), `${VALID_NIPC.slice(0, 3)} ${VALID_NIPC.slice(3, 6)} ${VALID_NIPC.slice(6)}`);
    await user.click(screen.getByRole('button', { name: 'Create company' }));

    await waitFor(() =>
      expect(companyApi.create).toHaveBeenCalledWith({ name: 'Sunset Kitchen Lda', city: 'Algarve', about: 'A small restaurant.', nipc: VALID_NIPC }),
    );
    expect(useToast.getState().message).toBe('Your company is ready.');
  });

  it('the tax number is optional: nothing is sent when the box is empty', async () => {
    const user = userEvent.setup();
    vi.mocked(companyApi.create).mockResolvedValue(COMPANY);
    await openCompany();
    await user.type(await screen.findByLabelText('Company name'), 'Sunset Kitchen Lda');
    await user.click(screen.getByRole('button', { name: 'Create company' }));
    await waitFor(() => expect(companyApi.create).toHaveBeenCalledWith({ name: 'Sunset Kitchen Lda', city: 'Lisbon', about: '', nipc: undefined }));
  });

  it('shows the reason when the server refuses', async () => {
    const user = userEvent.setup();
    vi.mocked(companyApi.create).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await openCompany();
    await user.type(await screen.findByLabelText('Company name'), 'Sunset Kitchen Lda');
    await user.click(screen.getByRole('button', { name: 'Create company' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
  });
});

describe('Edit company', () => {
  async function openEdit() {
    const user = userEvent.setup();
    await openCompany();
    await user.click(await screen.findByRole('button', { name: 'Edit company' }));
    const dialog = await screen.findByRole('dialog');
    return { user, dialog };
  }

  it('starts with the saved values and sends only what was changed', async () => {
    vi.mocked(companyApi.update).mockResolvedValue({ ...COMPANY, about: 'New text.' });
    const { user, dialog } = await openEdit();
    expect(within(dialog).getByLabelText('Company name')).toHaveValue('Demo Fresh Farms Lda');
    expect(within(dialog).getByLabelText('City')).toHaveValue('Alentejo');
    await user.clear(within(dialog).getByLabelText('About the company (optional)'));
    await user.type(within(dialog).getByLabelText('About the company (optional)'), 'New text.');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(companyApi.update).toHaveBeenCalledWith({ about: 'New text.' }));
    expect(useToast.getState().message).toBe('Company saved.');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes without asking the server when nothing changed', async () => {
    const { user, dialog } = await openEdit();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(companyApi.update).not.toHaveBeenCalled();
  });

  it('removing the tax number sends null', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, nipc: VALID_NIPC } });
    vi.mocked(companyApi.update).mockResolvedValue({ ...COMPANY, nipc: null });
    const { user, dialog } = await openEdit();
    expect(within(dialog).getByLabelText('NIPC (optional)')).toHaveValue(VALID_NIPC);
    await user.clear(within(dialog).getByLabelText('NIPC (optional)'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(companyApi.update).toHaveBeenCalledWith({ nipc: null }));
  });

  it('a verified company is warned that changing the name or NIPC removes the tick', async () => {
    vi.mocked(companyApi.mine).mockResolvedValue({ company: { ...COMPANY, verified: true, nipc: VALID_NIPC } });
    const { dialog } = await openEdit();
    expect(within(dialog).getByRole('note')).toHaveTextContent('the verified tick is removed until our team checks again');
  });

  it('an unverified company gets no such warning', async () => {
    const { dialog } = await openEdit();
    expect(within(dialog).queryByRole('note')).not.toBeInTheDocument();
  });
});

describe('Post a New Job', () => {
  async function openForm() {
    const user = userEvent.setup();
    await openCompany();
    const title = await screen.findByLabelText('Job title');
    return { user, title };
  }

  it('reminds employers that asking for money is not allowed', async () => {
    await openForm();
    expect(screen.getByText('Never ask workers to pay for a job, a contract or papers. Accounts that do this are removed.')).toBeInTheDocument();
  });

  it('needs a title and a salary before it can be published', async () => {
    const { user, title } = await openForm();
    const publish = screen.getByRole('button', { name: 'Publish Job' });
    expect(publish).toBeDisabled();
    await user.type(title, 'Be');
    await user.type(screen.getByLabelText('Salary'), '€900');
    expect(publish).toBeDisabled();
    await user.type(title, 'rry picker');
    expect(publish).toBeEnabled();
  });

  it('publishes with trimmed texts and a clean list of perks, then empties the form', async () => {
    vi.mocked(jobsApi.create).mockResolvedValue(job());
    const { user, title } = await openForm();
    await user.type(title, '  Strawberry picker ');
    await user.selectOptions(screen.getByLabelText('City'), 'Algarve');
    await user.selectOptions(screen.getByLabelText('Category'), 'restaurant');
    await user.type(screen.getByLabelText('Salary'), ' €920 / month ');
    await user.selectOptions(screen.getByLabelText('Accommodation'), 'provided');
    await user.type(screen.getByLabelText('Work place (optional)'), ' Farm in Odemira ');
    await user.type(screen.getByLabelText('Perks (optional, up to 5, with commas)'), 'Transport, Meals , meals, Contract');
    await user.type(screen.getByLabelText('Language needed (optional)'), ' Basic Portuguese ');
    await user.click(screen.getByRole('button', { name: 'Publish Job' }));

    await waitFor(() =>
      expect(jobsApi.create).toHaveBeenCalledWith({
        title: 'Strawberry picker',
        city: 'Algarve',
        category: 'restaurant',
        salary: '€920 / month',
        accommodation: 'provided',
        location: 'Farm in Odemira',
        perks: ['Transport', 'Meals', 'Contract'],
        language: 'Basic Portuguese',
      }),
    );
    expect(useToast.getState().message).toBe('Your job is live.');
    await waitFor(() => expect(title).toHaveValue(''));
  });

  it('keeps what was typed and shows the reason when the server refuses (for example 10 jobs an hour)', async () => {
    vi.mocked(jobsApi.create).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, title } = await openForm();
    await user.type(title, 'Strawberry picker');
    await user.type(screen.getByLabelText('Salary'), '€920');
    await user.click(screen.getByRole('button', { name: 'Publish Job' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(title).toHaveValue('Strawberry picker');
  });
});

describe('My jobs', () => {
  it('lists my jobs with open or closed, and the number of applicants (singular and plural)', async () => {
    await openCompany();
    const heading = await screen.findByRole('heading', { name: 'My jobs' });
    const list = within(heading.closest('section')!);
    expect(await list.findByText('Berry picker')).toBeInTheDocument();
    expect(list.getByText('Greenhouse worker')).toBeInTheDocument();
    expect(list.getByText('Open')).toBeInTheDocument();
    expect(list.getByText('Closed')).toBeInTheDocument();
    expect(list.getByText('1 applicant')).toBeInTheDocument();
    expect(list.getByText('3 applicants')).toBeInTheDocument();
  });

  it('has a friendly message when there are no jobs yet', async () => {
    vi.mocked(companyApi.overview).mockResolvedValue(overview({ jobs: [] }));
    await openCompany();
    expect(await screen.findByText('You have not posted a job yet.')).toBeInTheDocument();
  });

  it('an open job can be closed, and a closed job can be opened again', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.setStatus).mockResolvedValue(job());
    await openCompany();
    await user.click(await screen.findByRole('button', { name: 'Close job' }));
    await waitFor(() => expect(jobsApi.setStatus).toHaveBeenCalledWith('job-0000001', 'closed'));
    await user.click(screen.getByRole('button', { name: 'Open again' }));
    await waitFor(() => expect(jobsApi.setStatus).toHaveBeenCalledWith('job-0000002', 'active'));
  });

  it('Delete asks first and tells that applicants and questions go too', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.remove).mockResolvedValue({ ok: true });
    await openCompany();
    const heading = await screen.findByRole('heading', { name: 'My jobs' });
    await user.click((await within(heading.closest('section')!).findAllByRole('button', { name: 'Delete' }))[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Its applicants and questions are deleted too/)).toBeInTheDocument();
    expect(jobsApi.remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(jobsApi.remove).toHaveBeenCalledWith('job-0000001'));
  });

  it('the questions panel lets the company answer, and there is no way to ask or delete questions here', async () => {
    const user = userEvent.setup();
    const asked: JobQuestion = {
      id: 'question-0001',
      jobId: 'job-0000001',
      author: { id: 'person-0003', name: 'Tanvir Hasan', avatarUrl: null, city: null },
      text: 'Do I have to pay anything?',
      answer: null,
      answeredAt: null,
      createdAt: new Date().toISOString(),
    };
    vi.mocked(jobsApi.questions).mockResolvedValue({ items: [asked] });
    // The server sends back the whole question, and the screen swaps it in.
    vi.mocked(jobsApi.answer).mockResolvedValue({ ...asked, answer: 'No. Never.', answeredAt: new Date().toISOString() });
    await openCompany();
    await user.click(await screen.findByRole('button', { name: /Questions \(0\) – Berry picker/ }));
    expect(await screen.findByText('Do I have to pay anything?')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your question about this job')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove my question' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Your answer'), 'No. Never.');
    await user.click(screen.getByRole('button', { name: 'Send answer' }));
    await waitFor(() => expect(jobsApi.answer).toHaveBeenCalledWith('job-0000001', 'question-0001', 'No. Never.'));
    expect(await screen.findByText('No. Never.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
  });
});

describe('Recent applicants', () => {
  async function openApplicants() {
    const user = userEvent.setup();
    await openCompany();
    const heading = await screen.findByRole('heading', { name: 'Recent Applicants (Manage Status)' });
    return { user, section: within(heading.closest('section')!) };
  }

  it('shows who applied, for which job, and their legal status', async () => {
    const { section } = await openApplicants();
    expect(await section.findByText('Tanvir Hasan')).toBeInTheDocument();
    expect(section.getByText('Applied for Berry picker')).toBeInTheDocument();
    expect(section.getByText('NIF & NISS Ready')).toBeInTheDocument();
  });

  it('has a friendly message when nobody applied yet', async () => {
    vi.mocked(companyApi.applicants).mockResolvedValue(page([]));
    const { section } = await openApplicants();
    expect(await section.findByText('Nobody applied yet. New applicants will show here.')).toBeInTheDocument();
  });

  it('shows the new stage at once when it is changed, and tells the server', async () => {
    vi.mocked(companyApi.setApplicantStatus).mockResolvedValue({ status: 'interview' });
    const { user, section } = await openApplicants();
    const select = await section.findByLabelText('Status of Tanvir Hasan');
    expect(select).toHaveValue('new');
    await user.selectOptions(select, 'interview');
    expect(select).toHaveValue('interview');
    await waitFor(() => expect(companyApi.setApplicantStatus).toHaveBeenCalledWith('application-01', 'interview'));
  });

  it('puts the old stage back and shows the reason when the server refuses', async () => {
    vi.mocked(companyApi.setApplicantStatus).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, section } = await openApplicants();
    const select = await section.findByLabelText('Status of Tanvir Hasan');
    await user.selectOptions(select, 'hired');
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    await waitFor(() => expect(select).toHaveValue('new'));
  });

  it('the stage list is gentle: "Not selected" and never "Rejected"', async () => {
    const { section } = await openApplicants();
    const select = await section.findByLabelText('Status of Tanvir Hasan');
    expect(within(select).getByRole('option', { name: 'Not selected' })).toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: /reject/i })).not.toBeInTheDocument();
  });

  it('Message opens a marketplace chat with the person who applied', async () => {
    vi.mocked(companyApi.contactApplicant).mockResolvedValue({ id: 'chat-0000042' } as never);
    const { user, section } = await openApplicants();
    await user.click(await section.findByRole('button', { name: 'Message Tanvir Hasan' }));
    expect(companyApi.contactApplicant).toHaveBeenCalledWith('application-01');
    expect(await screen.findByTestId('where')).toHaveTextContent('/chats/chat-0000042');
  });

  it('"Show CV" shows the copy the person sent, with a phone link made of digits and + only', async () => {
    const { user, section } = await openApplicants();
    await user.click(await section.findByRole('button', { name: 'Show CV' }));
    expect(section.getByRole('link', { name: '+351 912 345 678' })).toHaveAttribute('href', 'tel:+351912345678');
    expect(section.getByText('Kitchen helper')).toBeInTheDocument();
    expect(section.getByText('I can start next week.')).toBeInTheDocument();
    expect(section.getByText('This is private. Use it only for this job. Do not share it.')).toBeInTheDocument();
    await user.click(section.getByRole('button', { name: 'Hide CV' }));
    expect(section.queryByText('Kitchen helper')).not.toBeInTheDocument();
  });

  it('a strange phone text can never become a link to anything but a phone number (security)', async () => {
    vi.mocked(companyApi.applicants).mockResolvedValue(page([applicant({ cv: { ...applicant().cv, phone: 'javascript:alert(1)//+351 91' } })]));
    const { user, section } = await openApplicants();
    await user.click(await section.findByRole('button', { name: 'Show CV' }));
    const link = section.getByRole('link', { name: /javascript/ });
    expect(link.getAttribute('href')).toMatch(/^tel:[0-9+]*$/);
  });

  it('loads more applicants with the cursor from the server', async () => {
    vi.mocked(companyApi.applicants).mockResolvedValueOnce(page([applicant()], 'cursor-2'));
    const { user, section } = await openApplicants();
    await section.findByText('Tanvir Hasan');
    vi.mocked(companyApi.applicants).mockResolvedValueOnce(page([applicant({ id: 'application-02', applicant: { id: 'person-0004', name: 'Jannat Ara', avatarUrl: null, city: null } })]));
    await user.click(section.getByRole('button', { name: 'Show more applicants' }));
    expect(await section.findByText('Jannat Ara')).toBeInTheDocument();
    expect(companyApi.applicants).toHaveBeenLastCalledWith('cursor-2');
  });
});
