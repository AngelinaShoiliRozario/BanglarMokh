import type { CompanyOverview, Cv, DocumentKind, Features, Job, JobRequirementsView, MyCompany } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { companyApi, cvApi, jobsApi, profileApi, trustApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { paths } from '@/lib/paths';
import { Company } from '@/screens/company/Company';
import { Jobs } from '@/screens/jobs/Jobs';
import { loginAsMe, renderApp } from '@/test-utils';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    profileApi: { ...actual.profileApi, features: vi.fn() },
    jobsApi: { list: vi.fn(), create: vi.fn(), setStatus: vi.fn(), remove: vi.fn(), questions: vi.fn(), answer: vi.fn(), ask: vi.fn(), removeQuestion: vi.fn(), apply: vi.fn(), contact: vi.fn() },
    companyApi: { mine: vi.fn(), create: vi.fn(), update: vi.fn(), overview: vi.fn(), applicants: vi.fn(), setApplicantStatus: vi.fn(), contactApplicant: vi.fn() },
    cvApi: { get: vi.fn(), put: vi.fn() },
    trustApi: { ...actual.trustApi, jobRequirements: vi.fn(), setJobRequirements: vi.fn(), shareOnApply: vi.fn() },
  };
});

const ON: Features = { verification: true, privateDocuments: true, companyChecks: false, references: true };
const OFF: Features = { verification: false, privateDocuments: false, companyChecks: false, references: false };
const CV: Cv = { fullName: 'Rafi Ahmed', phone: '+351 912 345 678', legalStatus: 'NIF & NISS Ready', city: 'Lisbon', skills: 'Kitchen helper', updatedAt: '2026-12-01T10:00:00.000Z' };
const COMPANY: MyCompany = { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: true, city: 'Alentejo', about: 'A demo farm company.', nipc: null, createdAt: '2026-12-01T10:00:00.000Z' };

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
    applicantCount: null,
    viewer: { isOwner: false, applied: false, applicationStatus: null },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

/** What the server says about a job: the list it asks for, and what this worker already has of it. */
function needs(docs: DocumentKind[], portuguese: 'basic' | 'good' | null, have: string[]): JobRequirementsView {
  const items = docs.map((key) => ({ key: key as string, met: have.includes(key) }));
  if (portuguese) items.push({ key: 'portuguese', met: have.includes('portuguese') });
  return { requirements: { docs, portuguese }, mine: items.length ? { met: items.filter((i) => i.met).length, total: items.length, items } : null };
}

const page = <T,>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor });

beforeEach(() => {
  for (const fn of [...Object.values(jobsApi), ...Object.values(companyApi), cvApi.get]) vi.mocked(fn).mockReset();
  vi.mocked(trustApi.jobRequirements).mockReset();
  vi.mocked(trustApi.setJobRequirements).mockReset();
  vi.mocked(trustApi.shareOnApply).mockReset();
  vi.mocked(profileApi.features).mockReset().mockResolvedValue(ON);
  vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
  vi.mocked(jobsApi.list).mockResolvedValue(page([job()]));
  vi.mocked(jobsApi.questions).mockResolvedValue({ items: [] });
  vi.mocked(jobsApi.apply).mockResolvedValue({ status: 'new' });
  vi.mocked(companyApi.mine).mockResolvedValue({ company: COMPANY });
  vi.mocked(companyApi.overview).mockResolvedValue(overview());
  vi.mocked(companyApi.applicants).mockResolvedValue(page([]));
  vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs([], null, []));
  useToast.getState().clear();
  loginAsMe();
});

function overview(over: Partial<CompanyOverview> = {}): CompanyOverview {
  return { company: COMPANY, activeJobs: 1, applicants: 0, views: 10, jobs: [job({ viewer: { isOwner: true, applied: false, applicationStatus: null }, applicantCount: 0 })], ...over };
}

/* ---------------- the worker: the apply sheet ---------------- */

async function openApply(forJob: Job = job()) {
  vi.mocked(jobsApi.list).mockResolvedValue(page([forJob]));
  const user = userEvent.setup();
  await renderApp(
    <Routes>
      <Route path="/jobs" element={<Jobs />} />
    </Routes>,
    '/jobs',
  );
  await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('button', { name: 'Confirm & Send Application' });
  return { user, dialog };
}

describe('Apply: what the job asks for', () => {
  it('asks nothing and shows nothing while the papers box is switched off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(OFF);
    const { dialog } = await openApply();
    expect(within(dialog).queryByText('This job asks for')).not.toBeInTheDocument();
    expect(trustApi.jobRequirements).not.toHaveBeenCalled();
  });

  it('shows nothing when the job asks for no papers', async () => {
    const { dialog } = await openApply();
    await waitFor(() => expect(trustApi.jobRequirements).toHaveBeenCalledWith('job-0000001'));
    expect(within(dialog).queryByText('This job asks for')).not.toBeInTheDocument();
  });

  it('shows "You have 2 of 4", a tick for what the person has, and a way to add the rest', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['residence_permit', 'nif', 'driving_licence'], 'basic', ['residence_permit', 'nif']));
    const { dialog } = await openApply();
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });
    expect(box).toHaveTextContent('You have 2 of 4');
    expect(box).toHaveTextContent('Residence permit');
    expect(box).toHaveTextContent('Driving licence');
    expect(box).toHaveTextContent('Portuguese: basic (A2 or better)');
    // The words tell which are done and which are not (the colour only helps).
    const items = within(box).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['Residence permitYou have this', 'NIF (tax number)You have this', 'Driving licenceNot yet', 'Portuguese: basic (A2 or better)Not yet']);
    expect(within(box).getByRole('link', { name: 'Open my papers' })).toHaveAttribute('href', paths.documents);
    expect(within(box).getByRole('link', { name: 'Add Portuguese to your languages' })).toHaveAttribute('href', paths.editProfile);
  });

  it('says so when the person has everything, and then offers no "add" links', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif'], 'good', ['nif', 'portuguese']));
    const { dialog } = await openApply();
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });
    expect(box).toHaveTextContent('You have everything this job asks for.');
    expect(within(box).queryByRole('link')).not.toBeInTheDocument();
  });

  it('applying still works when what the job asks for cannot be loaded', async () => {
    vi.mocked(trustApi.jobRequirements).mockRejectedValue(new ApiError(500, 'server_error', 'x'));
    const { user, dialog } = await openApply();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Send Application' }));
    await waitFor(() => expect(jobsApi.apply).toHaveBeenCalledTimes(1));
    expect(trustApi.shareOnApply).not.toHaveBeenCalled();
  });

  it('a link to the papers closes the sheet', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif'], null, []));
    const { user, dialog } = await openApply();
    await user.click(await within(dialog).findByRole('link', { name: 'Open my papers' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Apply: showing papers in the same step', () => {
  const REQUIRED = needs(['residence_permit', 'nif', 'driving_licence'], null, ['residence_permit', 'nif']);

  it('is off by default: applying sends only the application', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(REQUIRED);
    const { user, dialog } = await openApply();
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });
    expect(within(box).getByRole('switch', { name: 'Show these papers to the company' })).toHaveAttribute('aria-checked', 'false');
    expect(within(box).queryByText('For how long?')).not.toBeInTheDocument();
    expect(within(box).getByText(/The company sees only the last 3 digits of numbers/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Send Application' }));
    await waitFor(() => expect(jobsApi.apply).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trustApi.shareOnApply).not.toHaveBeenCalled();
    expect(useToast.getState().message).toBe('Application sent. The company can now see your CV.');
  });

  it('sends the application first, then shows only the papers the job lists AND the person has, for the chosen days', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(REQUIRED);
    vi.mocked(trustApi.shareOnApply).mockResolvedValue({} as never);
    const { user, dialog } = await openApply();
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });

    await user.click(within(box).getByRole('switch', { name: 'Show these papers to the company' }));
    expect(within(box).getByRole('button', { name: '14 days' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(box).getByRole('button', { name: '30 days' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Send Application' }));

    await waitFor(() => expect(trustApi.shareOnApply).toHaveBeenCalledTimes(1));
    // The driving licence is listed but not in the box, so it is not offered.
    expect(trustApi.shareOnApply).toHaveBeenCalledWith({ jobId: 'job-0000001', kinds: ['residence_permit', 'nif'], days: 30 });
    expect(vi.mocked(jobsApi.apply).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(trustApi.shareOnApply).mock.invocationCallOrder[0]!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToast.getState().message).toBe('Application sent. Your papers are shared with the company.');
  });

  it('does not offer to show papers to a company without the tick, and says why', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(REQUIRED);
    const { dialog } = await openApply(job({ company: { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: false } }));
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });
    expect(within(box).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(box).getByText('This company has no "Verified" tick, so you cannot share papers with it here.')).toBeInTheDocument();
  });

  it('does not offer to show papers when none of the listed papers is in the box', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif'], 'basic', ['portuguese']));
    const { dialog } = await openApply();
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });
    expect(within(box).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(box).getByText('You have none of these papers in your box yet.')).toBeInTheDocument();
  });

  it('a Portuguese level alone has nothing to show, so there is no switch', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs([], 'good', ['portuguese']));
    const { dialog } = await openApply();
    const box = await within(dialog).findByRole('region', { name: 'This job asks for' });
    expect(within(box).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(box).queryByText('You have none of these papers in your box yet.')).not.toBeInTheDocument();
  });

  it('keeps the truth when showing fails: the application WAS sent, and the reason is shown', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(REQUIRED);
    vi.mocked(trustApi.shareOnApply).mockRejectedValue(new ApiError(409, 'request_open', 'x'));
    const { user, dialog } = await openApply();
    await user.click(await within(dialog).findByRole('switch', { name: 'Show these papers to the company' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Send Application' }));

    await waitFor(() => expect(trustApi.shareOnApply).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const toast = useToast.getState();
    expect(toast.kind).toBe('error');
    expect(toast.message).toBe('Your application was sent, but the papers were not shared: This company already asked you for papers. Open "My papers" and answer that request.');
    // The card now says "Applied": the application did go through.
    expect(await screen.findByText('Applied')).toBeInTheDocument();
  });

  it('shows no papers when the application itself is refused, and keeps the sheet open', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(REQUIRED);
    vi.mocked(jobsApi.apply).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, dialog } = await openApply();
    await user.click(await within(dialog).findByRole('switch', { name: 'Show these papers to the company' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Send Application' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(trustApi.shareOnApply).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm & Send Application' })).toBeEnabled();
  });
});

/* ---------------- the company: choosing the papers ---------------- */

async function openCompany() {
  const user = userEvent.setup();
  await renderApp(
    <Routes>
      <Route path="/company" element={<Company />} />
    </Routes>,
    '/company',
  );
  return { user, title: await screen.findByLabelText('Job title') };
}

async function fillJob(user: ReturnType<typeof userEvent.setup>, title: HTMLElement) {
  await user.type(title, 'Strawberry picker');
  await user.type(screen.getByLabelText('Salary'), '€920 / month');
}

describe('Post a job: papers needed', () => {
  it('shows no choice while the papers box is switched off', async () => {
    vi.mocked(profileApi.features).mockResolvedValue(OFF);
    await openCompany();
    expect(screen.queryByRole('group', { name: 'Papers this job needs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Papers needed/ })).not.toBeInTheDocument();
  });

  it('saves the choice right after the job is published, papers in the order of the box', async () => {
    vi.mocked(jobsApi.create).mockResolvedValue(job({ id: 'job-0000009' }));
    vi.mocked(trustApi.setJobRequirements).mockResolvedValue(needs(['residence_permit', 'nif'], 'basic', []));
    const { user, title } = await openCompany();
    await fillJob(user, title);
    const box = await screen.findByRole('group', { name: 'Papers this job needs' });
    // Picked in a different order than the box shows them.
    await user.click(within(box).getByRole('button', { name: 'NIF' }));
    await user.click(within(box).getByRole('button', { name: 'Residence permit' }));
    await user.click(within(box).getByRole('button', { name: 'Basic (A2)' }));
    expect(within(box).getByRole('button', { name: 'Basic (A2)' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(box).getByRole('button', { name: 'Not needed' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Publish Job' }));

    await waitFor(() => expect(trustApi.setJobRequirements).toHaveBeenCalledWith('job-0000009', { docs: ['residence_permit', 'nif'], portuguese: 'basic' }));
    expect(vi.mocked(jobsApi.create).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(trustApi.setJobRequirements).mock.invocationCallOrder[0]!);
    await waitFor(() => expect(useToast.getState().message).toBe('Your job is live.'));
    // The form is empty again, including the papers.
    expect(screen.getByLabelText('Job title')).toHaveValue('');
    expect(within(screen.getByRole('group', { name: 'Papers this job needs' })).getByRole('button', { name: 'NIF' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('saves nothing extra when no paper was picked', async () => {
    vi.mocked(jobsApi.create).mockResolvedValue(job());
    const { user, title } = await openCompany();
    await fillJob(user, title);
    await screen.findByRole('group', { name: 'Papers this job needs' });
    await user.click(screen.getByRole('button', { name: 'Publish Job' }));
    await waitFor(() => expect(jobsApi.create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useToast.getState().message).toBe('Your job is live.'));
    expect(trustApi.setJobRequirements).not.toHaveBeenCalled();
  });

  it('never loses the job when the list of papers cannot be saved: it says so and where to try again', async () => {
    vi.mocked(jobsApi.create).mockResolvedValue(job());
    vi.mocked(trustApi.setJobRequirements).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user, title } = await openCompany();
    await fillJob(user, title);
    const box = await screen.findByRole('group', { name: 'Papers this job needs' });
    await user.click(within(box).getByRole('button', { name: 'NIF' }));
    await user.click(screen.getByRole('button', { name: 'Publish Job' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(useToast.getState().message).toBe('The job is posted, but the list of papers was not saved. Open "Papers needed" on the job to try again.');
    expect(screen.getByLabelText('Job title')).toHaveValue('');
  });

  it('allows at most 5 papers: the others are switched off until one is removed', async () => {
    const { user } = await openCompany();
    const box = await screen.findByRole('group', { name: 'Papers this job needs' });
    for (const name of ['Passport', 'Residence permit', 'NIF', 'NISS', 'Driving licence']) await user.click(within(box).getByRole('button', { name }));
    expect(within(box).getByRole('button', { name: 'Training certificate' })).toBeDisabled();
    expect(within(box).getByText('You can pick up to 5 papers.')).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Passport' }));
    expect(within(box).getByRole('button', { name: 'Training certificate' })).toBeEnabled();
  });
});

describe('My jobs: "Papers needed"', () => {
  const MINE = job({ viewer: { isOwner: true, applied: false, applicationStatus: null }, applicantCount: 0 });

  it('opens the saved list, lets the company change it, and saves it for this job', async () => {
    vi.mocked(trustApi.jobRequirements).mockResolvedValue(needs(['nif'], 'good', []));
    vi.mocked(trustApi.setJobRequirements).mockResolvedValue(needs(['nif', 'driving_licence'], null, []));
    const { user } = await openCompany();
    await user.click(await screen.findByRole('button', { name: 'Papers needed – Berry picker' }));
    const dialog = await screen.findByRole('dialog', { name: 'Papers needed: Berry picker' });

    const nif = await within(dialog).findByRole('button', { name: 'NIF' });
    await waitFor(() => expect(nif).toHaveAttribute('aria-pressed', 'true'));
    expect(within(dialog).getByRole('button', { name: 'Good (B1)' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(dialog).getByRole('button', { name: 'Driving licence' }));
    await user.click(within(dialog).getByRole('button', { name: 'Not needed' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(trustApi.setJobRequirements).toHaveBeenCalledWith(MINE.id, { docs: ['nif', 'driving_licence'], portuguese: null }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToast.getState().message).toBe('Saved. Workers see this before they apply.');
  });

  it('shows the reason and keeps the sheet when saving fails', async () => {
    vi.mocked(trustApi.setJobRequirements).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    const { user } = await openCompany();
    await user.click(await screen.findByRole('button', { name: 'Papers needed – Berry picker' }));
    const dialog = await screen.findByRole('dialog', { name: 'Papers needed: Berry picker' });
    await user.click(await within(dialog).findByRole('button', { name: 'NISS' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(screen.getByRole('dialog', { name: 'Papers needed: Berry picker' })).toBeInTheDocument();
  });

  it('cannot save before the saved list has loaded (it would overwrite it with an empty one)', async () => {
    let finish: (v: JobRequirementsView) => void = () => {};
    vi.mocked(trustApi.jobRequirements).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user } = await openCompany();
    await user.click(await screen.findByRole('button', { name: 'Papers needed – Berry picker' }));
    const dialog = await screen.findByRole('dialog', { name: 'Papers needed: Berry picker' });
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(trustApi.setJobRequirements).not.toHaveBeenCalled();
    finish(needs(['nif'], null, []));
    expect(await within(dialog).findByRole('button', { name: 'Save' })).toBeInTheDocument();
  });
});
