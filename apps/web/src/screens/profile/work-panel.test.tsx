import type { WorkCard } from '@banglarmokh/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api/http';
import { profileApi } from '@/lib/api/endpoints';
import { ME, loginAsMe, profile, renderApp } from '@/test-utils';
import { WorkPanel } from './WorkPanel';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    profileApi: {
      ...actual.profileApi,
      myWork: vi.fn(),
      addWork: vi.fn(),
      updateWork: vi.fn(),
      removeWork: vi.fn(),
      addTraining: vi.fn(),
      updateTraining: vi.fn(),
      removeTraining: vi.fn(),
    },
  };
});

const SELF = profile({ id: ME.id, name: 'Rafi Ahmed', relation: 'self' });
const JOB = { id: 'job-0000001', title: 'Dishwasher', employer: 'Pastelaria Sol', city: 'Lisbon', startMonth: '2024-03', endMonth: null, confirmed: false };
const OLD_JOB = { id: 'job-0000002', title: 'Farm worker', employer: 'Quinta Verde', city: '', startMonth: '2022-05', endMonth: '2023-09', confirmed: false };
const COURSE: WorkCard['training'][number] = { id: 'trn-0000001', kind: 'training', title: 'HACCP', issuer: 'ACT Lisbon', year: 2024, validUntil: null };

async function openPanel(card: WorkCard = { history: [JOB, OLD_JOB], training: [COURSE] }) {
  vi.mocked(profileApi.myWork).mockResolvedValue(card);
  await renderApp(<WorkPanel profile={SELF} own />);
  await screen.findByRole('region', { name: 'Work & CV' });
  return userEvent.setup();
}

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  for (const fn of [profileApi.myWork, profileApi.addWork, profileApi.updateWork, profileApi.removeWork, profileApi.addTraining, profileApi.updateTraining, profileApi.removeTraining]) vi.mocked(fn).mockReset();
  useToast.getState().clear();
  loginAsMe();
});

describe('work history', () => {
  it('shows each job with the employer, the place and the months ("now" for the job the person still has)', async () => {
    await openPanel();
    const current = await screen.findByRole('button', { name: 'Edit job: Dishwasher' });
    expect(current).toHaveTextContent('Pastelaria Sol · Lisbon');
    expect(current).toHaveTextContent('Mar 2024 – now');
    const old = screen.getByRole('button', { name: 'Edit job: Farm worker' });
    expect(old).toHaveTextContent('May 2022 – Sep 2023');
  });

  it('every row is at least 56px high, so a thumb can hit it', async () => {
    await openPanel();
    expect((await screen.findByRole('button', { name: 'Edit job: Dishwasher' })).className).toContain('min-h-14');
  });

  it('asks for every field before it saves, and sends nothing while a field is wrong', async () => {
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a job' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Write the job title (at least 2 letters).')).toBeInTheDocument();
    expect(within(dialog).getByText('Write the company or employer (at least 2 letters).')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose the month you started.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose the month you finished, or switch on “I still work here”.')).toBeInTheDocument();
    expect(profileApi.addWork).not.toHaveBeenCalled();
  });

  it('refuses an end before the start', async () => {
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a job' });
    fill('Job title', 'Cook');
    fill('Company or employer', 'Pastelaria Sol');
    fill('From (month)', '2024-05');
    fill('Until (month)', '2024-01');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('The end cannot be before the start.')).toBeInTheDocument();
    expect(profileApi.addWork).not.toHaveBeenCalled();
  });

  it('adds a job the person still has (no end month), says so, closes, and reloads the list', async () => {
    vi.mocked(profileApi.addWork).mockResolvedValue({ ...JOB, id: 'job-0000009' });
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a job' });
    expect(dialog).toHaveTextContent('Never write phone, passport, tax or bank numbers here.');
    await user.type(within(dialog).getByLabelText('Job title'), '  Dishwasher  ');
    await user.type(within(dialog).getByLabelText('Company or employer'), 'Pastelaria Sol');
    await user.type(within(dialog).getByLabelText('City (optional)'), 'Lisbon');
    fill('From (month)', '2024-03');
    await user.click(within(dialog).getByRole('switch', { name: 'I still work here' }));
    expect(within(dialog).queryByLabelText('Until (month)')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(profileApi.addWork).toHaveBeenCalledWith({ title: 'Dishwasher', employer: 'Pastelaria Sol', city: 'Lisbon', startMonth: '2024-03', endMonth: null }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToast.getState().message).toBe('Job saved');
    // the work card is asked for again, so the new row shows up
    await waitFor(() => expect(profileApi.myWork).toHaveBeenCalledTimes(2));
  });

  it('adds a job that has ended, with its end month', async () => {
    vi.mocked(profileApi.addWork).mockResolvedValue({ ...OLD_JOB, id: 'job-0000009' });
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a job' });
    await user.type(within(dialog).getByLabelText('Job title'), 'Farm worker');
    await user.type(within(dialog).getByLabelText('Company or employer'), 'Quinta Verde');
    fill('From (month)', '2022-05');
    fill('Until (month)', '2023-09');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(profileApi.addWork).toHaveBeenCalledWith({ title: 'Farm worker', employer: 'Quinta Verde', city: '', startMonth: '2022-05', endMonth: '2023-09' }));
  });

  it('changes a job: the form is filled with it and the save goes to that job only', async () => {
    vi.mocked(profileApi.updateWork).mockResolvedValue(JOB);
    const user = await openPanel();
    await user.click(await screen.findByRole('button', { name: 'Edit job: Dishwasher' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit job' });
    expect(within(dialog).getByLabelText('Job title')).toHaveValue('Dishwasher');
    expect(within(dialog).getByLabelText('Company or employer')).toHaveValue('Pastelaria Sol');
    expect(within(dialog).getByRole('switch', { name: 'I still work here' })).toBeChecked();
    await user.clear(within(dialog).getByLabelText('Job title'));
    await user.type(within(dialog).getByLabelText('Job title'), 'Kitchen helper');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(profileApi.updateWork).toHaveBeenCalledWith('job-0000001', { title: 'Kitchen helper', employer: 'Pastelaria Sol', city: 'Lisbon', startMonth: '2024-03', endMonth: null }));
    expect(profileApi.addWork).not.toHaveBeenCalled();
  });

  it('a form for one job never keeps the half-typed text of another job', async () => {
    const user = await openPanel();
    await user.click(await screen.findByRole('button', { name: 'Edit job: Dishwasher' }));
    let dialog = await screen.findByRole('dialog', { name: 'Edit job' });
    await user.type(within(dialog).getByLabelText('Job title'), ' XXX');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Edit job: Farm worker' }));
    dialog = await screen.findByRole('dialog', { name: 'Edit job' });
    expect(within(dialog).getByLabelText('Job title')).toHaveValue('Farm worker');
  });

  it('removes a job only after the person confirms', async () => {
    vi.mocked(profileApi.removeWork).mockResolvedValue({ ok: true });
    const user = await openPanel();
    await user.click(await screen.findByRole('button', { name: 'Edit job: Dishwasher' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit job' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove this job' }));
    const ask = await screen.findByRole('dialog', { name: 'Remove this job?' });
    expect(ask).toHaveTextContent('It is removed from your profile and from your CV.');
    expect(profileApi.removeWork).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(profileApi.removeWork).toHaveBeenCalledWith('job-0000001'));
    await waitFor(() => expect(useToast.getState().message).toBe('Job removed'));
  });

  it('a new job has no remove button', async () => {
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    expect(within(await screen.findByRole('dialog', { name: 'Add a job' })).queryByRole('button', { name: 'Remove this job' })).not.toBeInTheDocument();
  });

  it('shows the reason when the server refuses (for example a number in the text)', async () => {
    vi.mocked(profileApi.addWork).mockRejectedValue(new ApiError(400, 'sensitive_data', 'no numbers'));
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add a job' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a job' });
    await user.type(within(dialog).getByLabelText('Job title'), 'Cook');
    await user.type(within(dialog).getByLabelText('Company or employer'), 'Sol 123456789');
    fill('From (month)', '2024-03');
    await user.click(within(dialog).getByRole('switch', { name: 'I still work here' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    // the window stays open so the person can fix the text
    expect(screen.getByRole('dialog', { name: 'Add a job' })).toBeInTheDocument();
  });
});

describe('training and licences', () => {
  it('shows each one with what it is, who gave it and the year, and "valid until" for a licence', async () => {
    await openPanel({ history: [], training: [COURSE, { ...COURSE, id: 'trn-0000002', kind: 'licence', title: 'Driving licence B', issuer: 'IMT', year: null, validUntil: '2031-06-30' }] });
    expect(await screen.findByRole('button', { name: 'Edit: HACCP' })).toHaveTextContent('Training · ACT Lisbon · 2024');
    const licence = screen.getByRole('button', { name: 'Edit: Driving licence B' });
    expect(licence).toHaveTextContent('Licence · IMT');
    expect(licence).toHaveTextContent('Valid until Jun 30, 2031');
  });

  it('asks for a name, and a year that looks like a year', async () => {
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add training or a licence' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add training or a licence' });
    fill('Year (optional)', '1850');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Write the name (at least 2 letters).')).toBeInTheDocument();
    expect(within(dialog).getByText('Write a year like 2024.')).toBeInTheDocument();
    expect(profileApi.addTraining).not.toHaveBeenCalled();
  });

  it('keeps only digits in the year box', async () => {
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add training or a licence' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add training or a licence' });
    await user.type(within(dialog).getByLabelText('Year (optional)'), '20x2y4');
    expect(within(dialog).getByLabelText('Year (optional)')).toHaveValue('2024');
  });

  it('adds a licence with its end day', async () => {
    vi.mocked(profileApi.addTraining).mockResolvedValue({ ...COURSE, id: 'trn-0000009', kind: 'licence' });
    const user = await openPanel({ history: [], training: [] });
    await user.click(await screen.findByRole('button', { name: 'Add training or a licence' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add training or a licence' });
    await user.click(within(dialog).getByRole('button', { name: 'Licence' }));
    await user.type(within(dialog).getByLabelText('Name'), 'Driving licence B');
    await user.type(within(dialog).getByLabelText('Given by (optional)'), 'IMT');
    fill('Valid until (optional)', '2031-06-30');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(profileApi.addTraining).toHaveBeenCalledWith({ kind: 'licence', title: 'Driving licence B', issuer: 'IMT', year: null, validUntil: '2031-06-30' }));
    expect(useToast.getState().message).toBe('Saved');
  });

  it('changes one, and removes one only after the person confirms', async () => {
    vi.mocked(profileApi.updateTraining).mockResolvedValue(COURSE);
    vi.mocked(profileApi.removeTraining).mockResolvedValue({ ok: true });
    const user = await openPanel();
    await user.click(await screen.findByRole('button', { name: 'Edit: HACCP' }));
    let dialog = await screen.findByRole('dialog', { name: 'Edit training or licence' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('HACCP');
    expect(within(dialog).getByLabelText('Year (optional)')).toHaveValue('2024');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(profileApi.updateTraining).toHaveBeenCalledWith('trn-0000001', { kind: 'training', title: 'HACCP', issuer: 'ACT Lisbon', year: 2024, validUntil: null }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Edit: HACCP' }));
    dialog = await screen.findByRole('dialog', { name: 'Edit training or licence' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove this' }));
    const ask = await screen.findByRole('dialog', { name: 'Remove this?' });
    expect(profileApi.removeTraining).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(profileApi.removeTraining).toHaveBeenCalledWith('trn-0000001'));
  });
});
