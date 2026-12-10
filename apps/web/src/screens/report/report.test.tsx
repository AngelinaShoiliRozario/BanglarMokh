import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { loginAsMe, renderApp } from '@/test-utils';
import { Report } from './Report';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, reportsApi: { create: vi.fn() } };
});

const INVALID = 'This report link is not valid. Please open the report from the post, person or chat again.';
const SENT = { ok: true, blocked: false, authorName: null } as const;

async function openReport(type: string, id: string) {
  const user = userEvent.setup();
  await renderApp(<Report />, `/report?type=${type}&id=${encodeURIComponent(id)}`);
  return user;
}

const sendButton = () => screen.getByRole('button', { name: 'Send report' });
const radio = (name: string) => screen.getByRole('radio', { name });
const blockSwitch = () => screen.getByRole('switch', { name: 'Also block this person' });

beforeEach(() => {
  vi.mocked(reportsApi.create).mockReset();
  vi.mocked(reportsApi.create).mockResolvedValue(SENT);
  loginAsMe();
});

describe('Report: the link must be a known one', () => {
  it.each([
    ['no type and no id', '/report'],
    ['an unknown type', '/report?type=admin&id=job-0000001'],
    ['an id that is too short', '/report?type=job&id=abc'],
    ['an id with a tag in it', '/report?type=job&id=job-0000001%3Cscript%3E'],
    ['an id with a slash in it', '/report?type=service&id=..%2F..%2Fetc'],
    ['no id', '/report?type=service'],
  ])('refuses %s and sends nothing', async (_name, route) => {
    await renderApp(<Report />, route);
    expect(screen.getByText(INVALID)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send report' })).not.toBeInTheDocument();
    expect(reportsApi.create).not.toHaveBeenCalled();
  });
});

describe('Report a tag', () => {
  const id = 'tag-0000001';

  it('has its own title and says what is being reported', async () => {
    await openReport('tag', id);
    expect(screen.getByRole('heading', { name: 'Report this tag' })).toBeInTheDocument();
    expect(screen.getByText('You are reporting a tag.')).toBeInTheDocument();
  });

  it('has no "also block" switch, because a tag has no owner, and sends alsoBlock off', async () => {
    const user = await openReport('tag', id);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalledWith({ targetType: 'tag', targetId: id, reason: 'fee', details: undefined, alsoBlock: false }));
  });
});

describe('Report a company', () => {
  const id = 'company-0000001';

  it('has its own title and says what is being reported', async () => {
    await openReport('company', id);
    expect(screen.getByRole('heading', { name: 'Report this company' })).toBeInTheDocument();
    expect(screen.getByText('You are reporting a company or an agency.')).toBeInTheDocument();
  });

  it('starts with "Asking for money or a fee" (a fee is the main reason to report an agency), and never blocks the owner from here', async () => {
    const user = await openReport('company', id);
    expect(radio('Asking for money or a fee')).toBeChecked();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalledWith({ targetType: 'company', targetId: id, reason: 'fee', details: undefined, alsoBlock: false }));
  });
});

describe.each([
  ['job', 'Report this job', 'You are reporting a job offer.'],
  ['service', 'Report this service', 'You are reporting a service.'],
] as const)('Report a %s', (type, title, what) => {
  const id = `${type}-0000001`;

  it('has its own title and says what is being reported', async () => {
    await openReport(type, id);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByText(what)).toBeInTheDocument();
  });

  it('offers the six reasons, and starts with "Asking for money or a fee", the most common scam', async () => {
    await openReport(type, id);
    const reasons = ['Fake job or visa offer', 'Asking for money or a fee', 'Other scam or fraud', 'Harassment or hate', 'False information', 'Something else'];
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(reasons);
    expect(radio('Asking for money or a fee')).toBeChecked();
  });

  it('for money reasons the "also block" switch starts on, and the exact report is sent', async () => {
    const user = await openReport(type, id);
    expect(blockSwitch()).toHaveAttribute('aria-checked', 'true');
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalledWith({ targetType: type, targetId: id, reason: 'fee', details: undefined, alsoBlock: true }));
  });

  it('for other reasons the switch follows the reason and starts off', async () => {
    const user = await openReport(type, id);
    await user.click(radio('False information'));
    expect(blockSwitch()).toHaveAttribute('aria-checked', 'false');
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalledWith({ targetType: type, targetId: id, reason: 'false', details: undefined, alsoBlock: false }));
  });

  it('once the person touches the switch, their own choice stays, whatever reason they pick next', async () => {
    const user = await openReport(type, id);
    await user.click(blockSwitch());
    expect(blockSwitch()).toHaveAttribute('aria-checked', 'false');
    await user.click(radio('Other scam or fraud'));
    expect(blockSwitch()).toHaveAttribute('aria-checked', 'false');
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalledWith(expect.objectContaining({ reason: 'scam', alsoBlock: false })));
  });

  it('the details box only exists for "Something else", and only that text is ever sent', async () => {
    const user = await openReport(type, id);
    expect(screen.queryByLabelText(/Anything else we should know/)).not.toBeInTheDocument();
    await user.click(radio('Something else'));
    await user.type(screen.getByLabelText(/Anything else we should know/), '  They asked me for 200 euros.  ');
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalledWith(expect.objectContaining({ reason: 'other', details: 'They asked me for 200 euros.' })));
  });

  it('text typed for "Something else" is dropped when the person picks another reason (nothing hidden is sent)', async () => {
    const user = await openReport(type, id);
    await user.click(radio('Something else'));
    await user.type(screen.getByLabelText(/Anything else we should know/), 'secret words');
    await user.click(radio('Other scam or fraud'));
    expect(screen.queryByLabelText(/Anything else we should know/)).not.toBeInTheDocument();
    await user.click(sendButton());
    await waitFor(() => expect(reportsApi.create).toHaveBeenCalled());
    expect(vi.mocked(reportsApi.create).mock.calls[0]?.[0].details).toBeUndefined();
  });

  it('after sending it says thanks with the first name, the reason, and a tip about fees', async () => {
    const user = await openReport(type, id);
    await user.click(sendButton());
    expect(await screen.findByRole('heading', { name: 'Thanks, Rafi' })).toBeInTheDocument();
    expect(screen.getByText('Your report was sent.', { exact: false })).toHaveTextContent('Reason: Asking for money or a fee.');
    expect(screen.getByText(/Never pay a fee to get a job or a visa\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send report' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to feed' })).toHaveAttribute('href', '/');
  });

  it('tells who was blocked when the server blocked the owner', async () => {
    vi.mocked(reportsApi.create).mockResolvedValue({ ok: true, blocked: true, authorName: 'Imran Hossain' });
    const user = await openReport(type, id);
    await user.click(sendButton());
    expect(await screen.findByText('Imran Hossain is blocked')).toBeInTheDocument();
  });

  it('shows the reason and lets the person try again when the server refuses', async () => {
    vi.mocked(reportsApi.create).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    const user = await openReport(type, id);
    await user.click(sendButton());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(sendButton()).toBeEnabled();
    await user.click(sendButton());
    expect(await screen.findByRole('heading', { name: 'Thanks, Rafi' })).toBeInTheDocument();
    expect(reportsApi.create).toHaveBeenCalledTimes(2);
  });

  it('a double tap sends one report, not two (even if the form itself is sent again while it is busy)', async () => {
    let finish: (v: typeof SENT) => void = () => {};
    vi.mocked(reportsApi.create).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = await openReport(type, id);
    const button = sendButton();
    const form = button.closest('form')!;
    await user.click(button);
    await user.click(button);
    fireEvent.submit(form);
    // A request starts a moment after the tap, so give it that moment before counting.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(reportsApi.create).toHaveBeenCalledTimes(1);
    finish(SENT);
    await screen.findByRole('heading', { name: 'Thanks, Rafi' });
  });

  it('the page says the report is private and that real employers never ask for a fee', async () => {
    await openReport(type, id);
    const main = screen.getByRole('main');
    expect(within(main).getByText(/Your report is private\./)).toBeInTheDocument();
    expect(within(main).getByText(/Real employers never ask workers for a fee\./)).toBeInTheDocument();
  });
});
