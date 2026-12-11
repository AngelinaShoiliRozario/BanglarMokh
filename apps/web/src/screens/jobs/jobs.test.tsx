import type { Cv, Job, JobQuestion } from '@banglarmokh/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { cvApi, jobsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { useSession } from '@/lib/session';
import { ME, loginAsMe, renderApp } from '@/test-utils';
import { Jobs } from './Jobs';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    jobsApi: { list: vi.fn(), apply: vi.fn(), contact: vi.fn(), questions: vi.fn(), ask: vi.fn(), answer: vi.fn(), removeQuestion: vi.fn() },
    cvApi: { get: vi.fn(), put: vi.fn() },
  };
});

const CV: Cv = { fullName: 'Rafi Ahmed', phone: '+351 912 345 678', legalStatus: 'NIF & NISS Ready', city: 'Lisbon', skills: 'Kitchen helper', updatedAt: '2026-12-01T10:00:00.000Z' };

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
    perks: ['Meals included'],
    language: 'Basic Portuguese helps',
    status: 'active',
    questionCount: 0,
    applicantCount: null,
    viewer: { isOwner: false, applied: false, applicationStatus: null },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function question(over: Partial<JobQuestion> = {}): JobQuestion {
  return {
    id: 'question-0001',
    jobId: 'job-0000001',
    author: { id: 'person-0002', name: 'Tanvir Hasan', avatarUrl: null, city: null },
    text: 'Do I have to pay anything?',
    answer: null,
    answeredAt: null,
    createdAt: new Date().toISOString(),
    ...over,
  };
}

/** Shows where the router is, so a test can see that a tap moved the person to another page. */
function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

async function openJobs() {
  const view = await renderApp(
    <Routes>
      <Route path="/jobs" element={<Jobs />} />
      <Route path="/chats/:id" element={<Where />} />
    </Routes>,
    '/jobs',
  );
  return view;
}

const page = (items: Job[], nextCursor: string | null = null) => ({ items, nextCursor });

beforeEach(() => {
  for (const fn of Object.values(jobsApi)) vi.mocked(fn).mockReset();
  vi.mocked(cvApi.get).mockReset();
  vi.mocked(cvApi.get).mockResolvedValue({ cv: null });
  vi.mocked(jobsApi.list).mockResolvedValue(page([job()]));
  vi.mocked(jobsApi.questions).mockResolvedValue({ items: [] });
  useToast.getState().clear();
  loginAsMe();
});

describe('Jobs list', () => {
  it('shows the jobs: company, title, place, pay and perks', async () => {
    await openJobs();
    expect(await screen.findByRole('heading', { name: 'Berry picker' })).toBeInTheDocument();
    expect(screen.getByText('Demo Fresh Farms Lda')).toBeInTheDocument();
    expect(screen.getByText('€1,000 / month')).toBeInTheDocument();
    expect(screen.getByText(/Near Odemira, Alentejo/)).toBeInTheDocument();
    expect(screen.getByText('Shared room available')).toBeInTheDocument();
    expect(screen.getByText('Meals included')).toBeInTheDocument();
    expect(screen.getByText(/Basic Portuguese helps/)).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('says "Hiring" instead of "New" for a job older than 3 days', async () => {
    vi.mocked(jobsApi.list).mockResolvedValue(page([job({ createdAt: '2026-01-01T00:00:00.000Z' })]));
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    expect(screen.getByText('Hiring')).toBeInTheDocument();
  });

  it('shows a loading state, then a friendly message when there are no jobs yet', async () => {
    vi.mocked(jobsApi.list).mockResolvedValue(page([]));
    await openJobs();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('No jobs are posted yet. Please check again soon.')).toBeInTheDocument();
  });

  it('shows an error with a retry button when the list cannot be loaded', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.list).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await openJobs();
    const retry = await screen.findByRole('button', { name: /try again|retry/i });
    vi.mocked(jobsApi.list).mockResolvedValue(page([job()]));
    await user.click(retry);
    expect(await screen.findByRole('heading', { name: 'Berry picker' })).toBeInTheDocument();
  });

  it('filters by industry: the chip is pressed and the server gets the category', async () => {
    const user = userEvent.setup();
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    const group = screen.getByRole('group', { name: 'Industry' });
    expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(group).getByRole('button', { name: /Kitchen/ }));
    expect(within(group).getByRole('button', { name: /Kitchen/ })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(jobsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'restaurant' })));
  });

  it('filters by city', async () => {
    const user = userEvent.setup();
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    await user.selectOptions(screen.getByLabelText('City'), 'Porto');
    await waitFor(() => expect(jobsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ city: 'Porto' })));
  });

  it('searches after a short pause, with the text trimmed, and says so when nothing matches', async () => {
    const user = userEvent.setup();
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    vi.mocked(jobsApi.list).mockResolvedValue(page([]));
    await user.type(screen.getByLabelText('Search job or company'), '  farm ');
    await waitFor(() => expect(jobsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'farm' })));
    expect(await screen.findByText('No jobs found. Try another city or industry.')).toBeInTheDocument();
  });

  it('loads the next page with the cursor from the server', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.list).mockResolvedValueOnce(page([job()], 'cursor-2'));
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    vi.mocked(jobsApi.list).mockResolvedValueOnce(page([job({ id: 'job-0000002', title: 'Greenhouse worker' })]));
    await user.click(screen.getByRole('button', { name: 'Show more jobs' }));
    expect(await screen.findByRole('heading', { name: 'Greenhouse worker' })).toBeInTheDocument();
    expect(jobsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'cursor-2' }));
    expect(screen.queryByRole('button', { name: 'Show more jobs' })).not.toBeInTheDocument();
  });

  it('the CV banner leads to the CV page: "Make my CV" first, "Open my CV" once the profile has a trade or skills', async () => {
    const { unmount } = await openJobs();
    const build = await screen.findByRole('link', { name: 'Make my CV' });
    expect(build).toHaveAttribute('href', '/cv');
    unmount();

    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    await openJobs();
    expect(await screen.findByRole('link', { name: 'Open my CV' })).toHaveAttribute('href', '/cv');
  });
});

describe('Job card', () => {
  it('a verified company has a tick that screen readers can read', async () => {
    vi.mocked(jobsApi.list).mockResolvedValue(page([job({ company: { id: 'company-01', name: 'Demo Fresh Farms Lda', verified: true } })]));
    await openJobs();
    expect(await screen.findByText('Verified company')).toBeInTheDocument();
  });

  it('your own job has no Apply, Message or Report buttons', async () => {
    vi.mocked(jobsApi.list).mockResolvedValue(page([job({ viewer: { isOwner: true, applied: false, applicationStatus: null } })]));
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    expect(screen.getByText('Your job')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1-Tap Apply' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Message /i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Report this job' })).not.toBeInTheDocument();
  });

  it('after applying it says "Applied", and shows the stage the company moved you to', async () => {
    vi.mocked(jobsApi.list).mockResolvedValue(
      page([
        job({ viewer: { isOwner: false, applied: true, applicationStatus: 'new' } }),
        job({ id: 'job-0000002', title: 'Kitchen assistant', viewer: { isOwner: false, applied: true, applicationStatus: 'interview' } }),
        job({ id: 'job-0000003', title: 'Delivery rider', viewer: { isOwner: false, applied: true, applicationStatus: 'rejected' } }),
      ]),
    );
    await openJobs();
    await screen.findByRole('heading', { name: 'Berry picker' });
    expect(screen.getByText('Applied')).toBeInTheDocument();
    expect(screen.getByText('Interview')).toBeInTheDocument();
    // The wording is gentle on purpose: "Not selected", never "Rejected".
    expect(screen.getByText('Not selected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1-Tap Apply' })).not.toBeInTheDocument();
  });

  it('the report flag opens the report page for this job', async () => {
    await openJobs();
    const flag = await screen.findByRole('link', { name: 'Report this job' });
    expect(flag).toHaveAttribute('href', '/report?type=job&id=job-0000001');
  });

  it('Message opens a marketplace chat with the company', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.contact).mockResolvedValue({ id: 'chat-0000001' } as never);
    await openJobs();
    await user.click(await screen.findByRole('button', { name: 'Message Demo Fresh Farms Lda about Berry picker' }));
    expect(jobsApi.contact).toHaveBeenCalledWith('job-0000001');
    expect(await screen.findByTestId('where')).toHaveTextContent('/chats/chat-0000001');
  });

  it('Message shows the reason when the server says no', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.contact).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await openJobs();
    await user.click(await screen.findByRole('button', { name: /Message Demo Fresh Farms Lda/ }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(useToast.getState().message).toBeTruthy();
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });
});

describe('Questions and answers under a job', () => {
  it('opens and closes, and loads the questions only when opened', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.questions).mockResolvedValue({ items: [question({ answer: 'No. You sign a contract first.', answeredAt: new Date().toISOString() })] });
    await openJobs();
    const toggle = await screen.findByRole('button', { name: /Q&A \(0\) – Berry picker/ });
    expect(jobsApi.questions).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('Do I have to pay anything?')).toBeInTheDocument();
    expect(screen.getByText('No. You sign a contract first.')).toBeInTheDocument();
    expect(screen.getByText('Tanvir Hasan asked')).toBeInTheDocument();

    await user.click(toggle);
    expect(screen.queryByText('Do I have to pay anything?')).not.toBeInTheDocument();
  });

  it('asks a question with the text trimmed, and the button needs at least 3 letters', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.ask).mockResolvedValue(question({ id: 'question-0002', text: 'Is housing free?', author: { id: ME.id, name: ME.name, avatarUrl: null, city: null } }));
    await openJobs();
    await user.click(await screen.findByRole('button', { name: /Q&A \(0\)/ }));
    const box = await screen.findByLabelText('Your question about this job');
    const send = screen.getByRole('button', { name: 'Ask' });

    await user.type(box, 'Is');
    expect(send).toBeDisabled();
    await user.clear(box);
    await user.type(box, '  Is housing free?  ');
    expect(send).toBeEnabled();
    await user.click(send);

    await waitFor(() => expect(jobsApi.ask).toHaveBeenCalledWith('job-0000001', 'Is housing free?'));
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('only the person who asked sees "Remove my question"', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.questions).mockResolvedValue({
      items: [
        question({ id: 'question-0001' }),
        question({ id: 'question-0002', text: 'My own question here', author: { id: ME.id, name: ME.name, avatarUrl: null, city: null } }),
      ],
    });
    vi.mocked(jobsApi.removeQuestion).mockResolvedValue({ ok: true });
    await openJobs();
    await user.click(await screen.findByRole('button', { name: /Q&A \(0\)/ }));
    await screen.findByText('My own question here');
    const buttons = screen.getAllByRole('button', { name: 'Remove my question' });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]!);
    await waitFor(() => expect(jobsApi.removeQuestion).toHaveBeenCalledWith('job-0000001', 'question-0002'));
  });

  it('nobody can ask on a closed job', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.list).mockResolvedValue(page([job({ status: 'closed' })]));
    await openJobs();
    await user.click(await screen.findByRole('button', { name: /Q&A \(0\)/ }));
    await screen.findByText('No questions yet. Ask about pay, papers or housing.');
    expect(screen.queryByLabelText('Your question about this job')).not.toBeInTheDocument();
  });

  it('the company can answer (once) but cannot ask, and cannot delete other people’s questions', async () => {
    const user = userEvent.setup();
    vi.mocked(jobsApi.list).mockResolvedValue(page([job({ viewer: { isOwner: true, applied: false, applicationStatus: null } })]));
    vi.mocked(jobsApi.questions).mockResolvedValue({ items: [question()] });
    vi.mocked(jobsApi.answer).mockResolvedValue(question({ answer: 'No payment, ever.', answeredAt: new Date().toISOString() }));
    await openJobs();
    await user.click(await screen.findByRole('button', { name: /Q&A \(0\)/ }));
    await screen.findByText('Do I have to pay anything?');

    expect(screen.queryByLabelText('Your question about this job')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove my question' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Your answer'), ' No payment, ever. ');
    await user.click(screen.getByRole('button', { name: 'Send answer' }));
    await waitFor(() => expect(jobsApi.answer).toHaveBeenCalledWith('job-0000001', 'question-0001', 'No payment, ever.'));
  });
});

describe('Apply sheet (1-Tap Apply)', () => {
  it('asks for a CV first when the person has none (and sends nothing)', async () => {
    const user = userEvent.setup();
    await openJobs();
    await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Add your trade and skills to your profile before you apply. It takes 1 minute.')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Edit my profile' })).toHaveAttribute('href', '/profile/edit');
    expect(within(dialog).queryByRole('button', { name: 'Confirm & Send Application' })).not.toBeInTheDocument();
    expect(jobsApi.apply).not.toHaveBeenCalled();
  });

  it('tells the person exactly what the company will receive, and warns about scams', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    await openJobs();
    await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('CV of Rafi Ahmed')).toBeInTheDocument();
    expect(within(dialog).getByText('The company gets a copy: name, phone, city, legal status and skills.')).toBeInTheDocument();
    expect(within(dialog).getByRole('note')).toHaveTextContent('A real employer never asks for money to give you a job');
    expect(within(dialog).getByText('Never write bank, card or passport numbers.')).toBeInTheDocument();
  });

  it('a CV made from the profile says the phone number is NOT shared (the company answers in the app)', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: { ...CV, phone: '', legalStatus: '' } });
    await openJobs();
    await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('The company gets a copy: name, city, trade and skills. Your phone number is not shared. The company answers you in the app.')).toBeInTheDocument();
  });

  it('sends the application with the trimmed note, shows a message, closes, and the card says "Applied"', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    vi.mocked(jobsApi.apply).mockResolvedValue({ status: 'new' });
    await openJobs();
    await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByLabelText('Note to the company (optional)'), '  I can start next week.  ');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Send Application' }));

    await waitFor(() => expect(jobsApi.apply).toHaveBeenCalledWith('job-0000001', 'I can start next week.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToast.getState().message).toBe('Application sent. The company can now see your CV.');
    expect(await screen.findByText('Applied')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1-Tap Apply' })).not.toBeInTheDocument();
  });

  it('does not send twice when the button is tapped again while the first send is running', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    let finish: (v: { status: 'new' }) => void = () => {};
    vi.mocked(jobsApi.apply).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await openJobs();
    await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = await within(dialog).findByRole('button', { name: 'Confirm & Send Application' });
    await user.click(confirm);
    await user.click(confirm);
    expect(jobsApi.apply).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
    await act(async () => finish({ status: 'new' }));
  });

  it('keeps the sheet open and shows the reason when the server refuses', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    vi.mocked(jobsApi.apply).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await openJobs();
    await user.click(await screen.findByRole('button', { name: '1-Tap Apply' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Confirm & Send Application' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm & Send Application' })).toBeEnabled();
  });

  it('a note written for one job never moves to the next job', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    vi.mocked(jobsApi.list).mockResolvedValue(page([job(), job({ id: 'job-0000002', title: 'Greenhouse worker' })]));
    await openJobs();
    const apply = await screen.findAllByRole('button', { name: '1-Tap Apply' });
    await user.click(apply[0]!);
    let dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByLabelText('Note to the company (optional)'), 'First job note');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getAllByRole('button', { name: '1-Tap Apply' })[1]!);
    dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByLabelText('Note to the company (optional)')).toHaveValue('');
  });
});

describe('who is logged in', () => {
  it('uses the session, not a stored name (sanity check of the test setup)', () => {
    expect(useSession.getState().me?.id).toBe(ME.id);
  });
});
