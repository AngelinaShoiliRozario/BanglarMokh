import type { Cv } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { chatsApi, cvApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { cvMessageText } from '@/lib/marketplace';
import { loginAsMe, renderApp } from '@/test-utils';
import { CvChip, MarketBanner } from './MarketTools';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    cvApi: { get: vi.fn(), put: vi.fn() },
    chatsApi: { ...actual.chatsApi, send: vi.fn() },
  };
});

const CV: Cv = { fullName: 'Rafi Ahmed', phone: '+351 912 345 678', legalStatus: 'NIF & NISS Ready', city: 'Lisbon', skills: 'Kitchen helper', updatedAt: '2026-12-01T10:00:00.000Z' };

beforeEach(() => {
  vi.mocked(cvApi.get).mockReset();
  vi.mocked(chatsApi.send).mockReset();
  useToast.getState().clear();
  loginAsMe();
});

describe('MarketBanner (the yellow warning in chats that started from a job or a service)', () => {
  it('warns about paying money and sharing bank, card or passport numbers', async () => {
    await renderApp(<MarketBanner chatId="chat-0000001" />);
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('Never pay money to get a job or a service.');
    expect(note).toHaveTextContent('Do not send bank, card or passport numbers.');
  });

  it('has a link that reports exactly this chat', async () => {
    await renderApp(<MarketBanner chatId="chat-0000001" />);
    expect(screen.getByRole('link', { name: 'Report this chat' })).toHaveAttribute('href', '/report?type=chat&id=chat-0000001');
  });
});

describe('CvChip ("Send my Portuguese CV" above the message box)', () => {
  it('shows nothing until it is known whether the person has a CV', async () => {
    let release: (v: { cv: Cv | null }) => void = () => {};
    vi.mocked(cvApi.get).mockReturnValue(new Promise((resolve) => (release = resolve)));
    const { container } = await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    expect(container).toBeEmptyDOMElement();
    release({ cv: CV });
    expect(await screen.findByRole('button', { name: /Send my Portuguese CV/ })).toBeInTheDocument();
  });

  it('without a CV it offers "Fill in my profile first" (a link to Edit profile, where the trade and skills are typed) and no way to send', async () => {
    vi.mocked(cvApi.get).mockResolvedValue({ cv: null });
    await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    expect(await screen.findByRole('link', { name: /Fill in my profile first/ })).toHaveAttribute('href', '/profile/edit');
    expect(screen.queryByRole('button', { name: /Send my Portuguese CV/ })).not.toBeInTheDocument();
  });

  it('a tap only asks: the pop-up names who gets the CV and what is in it, and nothing is sent yet', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    await renderApp(<CvChip chatId="chat-0000001" name="Imran Hossain" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send your CV?' });
    expect(dialog).toHaveTextContent('Imran Hossain will get a message with your name, phone, city, legal status and skills.');
    expect(chatsApi.send).not.toHaveBeenCalled();
  });

  it('a CV made from the profile has no phone number: the pop-up says so and the message has no empty "Contacto" line', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: { ...CV, phone: '', legalStatus: '' } });
    vi.mocked(chatsApi.send).mockResolvedValue({ id: 'message-0001' } as never);
    await renderApp(<CvChip chatId="chat-0000001" name="Imran Hossain" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send your CV?' });
    expect(dialog).toHaveTextContent('Imran Hossain will get a message with your name, city and skills. Your phone number is not sent.');
    await user.click(within(dialog).getByRole('button', { name: 'Send CV' }));
    await waitFor(() => expect(chatsApi.send).toHaveBeenCalled());
    const text = (vi.mocked(chatsApi.send).mock.calls[0]?.[1] as { text: string }).text;
    expect(text.split('\n')).toEqual(['📄 Currículo Vitae', 'Rafi Ahmed', 'Cidade: Lisbon', 'Competências: Kitchen helper']);
  });

  it('"Cancel" sends nothing and closes the pop-up', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(chatsApi.send).not.toHaveBeenCalled();
  });

  it('"Send CV" sends one plain text message to this chat only, then says "CV sent."', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    vi.mocked(chatsApi.send).mockResolvedValue({ id: 'message-0001' } as never);
    await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send CV' }));
    await waitFor(() => expect(chatsApi.send).toHaveBeenCalledTimes(1));
    expect(chatsApi.send).toHaveBeenCalledWith('chat-0000001', { type: 'text', text: cvMessageText(CV) });
    expect(useToast.getState().message).toBe('CV sent.');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('the message holds only the five CV fields, with Portuguese headings (nothing else about the person)', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    vi.mocked(chatsApi.send).mockResolvedValue({ id: 'message-0001' } as never);
    await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send CV' }));
    await waitFor(() => expect(chatsApi.send).toHaveBeenCalled());
    const body = vi.mocked(chatsApi.send).mock.calls[0]?.[1];
    expect(body).toEqual({ type: 'text', text: expect.any(String) });
    const text = (body as { text: string }).text;
    expect(text.split('\n')).toEqual(['📄 Currículo Vitae', 'Rafi Ahmed', 'Contacto: +351 912 345 678', 'Cidade: Lisbon', 'Situação legal: NIF & NISS Ready', 'Competências: Kitchen helper']);
    expect(text).not.toContain(CV.updatedAt);
  });

  it('shows the reason and closes the pop-up when sending fails', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    vi.mocked(chatsApi.send).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send CV' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('a double tap on "Send CV" sends the CV only once (the same CV is never sent twice by accident)', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    let finish: (v: never) => void = () => {};
    vi.mocked(chatsApi.send).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderApp(<CvChip chatId="chat-0000001" name="Imran" />);
    await user.click(await screen.findByRole('button', { name: /Send my Portuguese CV/ }));
    const confirm = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send CV' });
    await user.click(confirm);
    await user.click(confirm);
    expect(chatsApi.send).toHaveBeenCalledTimes(1);
    finish({ id: 'message-0001' } as never);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
