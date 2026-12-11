import type { ReferenceInvite } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import i18n from '@/i18n';
import { publicApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { errorText } from '@/lib/error-text';
import { renderApp } from '@/test-utils';
import { ReferencePage } from './ReferencePage';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, publicApi: { cv: vi.fn(), trust: vi.fn(), reference: vi.fn(), answerReference: vi.fn() } };
});

const TOKEN = 'r'.repeat(32);

function invite(over: Partial<ReferenceInvite> = {}): ReferenceInvite {
  return { personName: 'Rafi Ahmed', title: 'Kitchen helper', employer: 'Pastelaria Sol', startMonth: '2024-03', endMonth: '2025-08', expiresAt: '2026-12-20T10:00:00.000Z', ...over };
}

async function openPage(route = `/r/${TOKEN}`) {
  // Nobody is logged in: the person who is asked has no account.
  const user = userEvent.setup();
  const view = await renderApp(
    <Routes>
      <Route path="/r/:token" element={<ReferencePage />} />
    </Routes>,
    route,
  );
  return { user, ...view };
}

beforeEach(() => {
  vi.mocked(publicApi.reference).mockReset().mockResolvedValue(invite());
  vi.mocked(publicApi.answerReference).mockReset().mockResolvedValue({ ok: true });
  useToast.getState().clear();
});

afterEach(async () => {
  await i18n.changeLanguage('en');
  try {
    localStorage.removeItem('bm_lang');
  } catch {
    /* ignore */
  }
});

describe('The reference page (/r/:token)', () => {
  it('shows who asked, the job, the dates, and the three sentences', async () => {
    await openPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Rafi Ahmed asked you to confirm a job' })).toBeInTheDocument();
    expect(publicApi.reference).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByText('Kitchen helper at Pastelaria Sol')).toBeInTheDocument();
    expect(screen.getByText('Mar 2024 to Aug 2025')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'How do you know Rafi Ahmed from work?' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'I worked with Rafi Ahmed and I know them.' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'The job and the dates above are right.' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'I am not a family member of Rafi Ahmed.' })).toBeInTheDocument();
  });

  it('says "now" for a job that has no end', async () => {
    vi.mocked(publicApi.reference).mockResolvedValue(invite({ endMonth: null }));
    await openPage();
    expect(await screen.findByText('Mar 2024 to now')).toBeInTheDocument();
  });

  it('asks only once for the invitation, and keeps search engines and the tab title away from the name', async () => {
    const before = document.title;
    const { unmount } = await openPage();
    await screen.findByRole('heading', { level: 1, name: /asked you to confirm a job/ });
    expect(publicApi.reference).toHaveBeenCalledTimes(1);
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
    expect(document.title).toBe('A reference request');
    expect(document.title).not.toContain('Rafi');
    unmount();
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
    expect(document.title).toBe(before);
  });

  it('writes the name and the job as plain text, never as markup', async () => {
    vi.mocked(publicApi.reference).mockResolvedValue(invite({ personName: '<img src=x onerror=alert(1)>', employer: '<b>Sol</b>' }));
    const { container } = await openPage();
    expect(await screen.findByRole('heading', { level: 1, name: '<img src=x onerror=alert(1)> asked you to confirm a job' })).toBeInTheDocument();
    expect(screen.getByText('Kitchen helper at <b>Sol</b>')).toBeInTheDocument();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  describe('Confirm', () => {
    it('needs a relation and all three sentences, and sends nothing before that', async () => {
      const { user } = await openPage();
      await user.click(await screen.findByRole('button', { name: 'Confirm' }));
      expect(await screen.findByText('Choose how you know this person from work.')).toBeInTheDocument();
      expect(screen.getByText('Tick all three sentences to confirm, or choose "No".')).toBeInTheDocument();
      expect(publicApi.answerReference).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Manager' }));
      await user.click(screen.getByRole('checkbox', { name: 'I worked with Rafi Ahmed and I know them.' }));
      await user.click(screen.getByRole('checkbox', { name: 'The job and the dates above are right.' }));
      await user.click(screen.getByRole('button', { name: 'Confirm' }));
      // The third sentence is still not ticked.
      expect(screen.getByText('Tick all three sentences to confirm, or choose "No".')).toBeInTheDocument();
      expect(screen.queryByText('Choose how you know this person from work.')).not.toBeInTheDocument();
      expect(publicApi.answerReference).not.toHaveBeenCalled();
    });

    it('sends the relation and the three sentences, then thanks the person and removes the form', async () => {
      const { user } = await openPage();
      await user.click(await screen.findByRole('button', { name: 'Colleague' }));
      expect(screen.getByRole('button', { name: 'Colleague' })).toHaveAttribute('aria-pressed', 'true');
      for (const name of ['I worked with Rafi Ahmed and I know them.', 'The job and the dates above are right.', 'I am not a family member of Rafi Ahmed.']) {
        await user.click(screen.getByRole('checkbox', { name }));
      }
      await user.click(screen.getByRole('button', { name: 'Confirm' }));
      await waitFor(() => expect(publicApi.answerReference).toHaveBeenCalledTimes(1));
      expect(publicApi.answerReference).toHaveBeenCalledWith(TOKEN, { answer: 'confirm', relation: 'colleague', knowsPerson: true, datesOk: true, notFamily: true });
      expect(await screen.findByText('Thank you. Your answer was saved.')).toBeInTheDocument();
      expect(screen.getByText('We keep only your answer. We do not keep your phone number.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    });
  });

  describe('No, I cannot confirm this', () => {
    it('sends only the word "decline" (no relation, no sentences)', async () => {
      const { user } = await openPage();
      await user.click(await screen.findByRole('button', { name: 'No, I cannot confirm this' }));
      await waitFor(() => expect(publicApi.answerReference).toHaveBeenCalledWith(TOKEN, { answer: 'decline' }));
      expect(await screen.findByText('Thank you. Your answer was saved.')).toBeInTheDocument();
    });
  });

  describe('a link that does not work', () => {
    it('says one plain sentence and shows no form when the link is old, used, removed or never made', async () => {
      vi.mocked(publicApi.reference).mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
      await openPage();
      expect(await screen.findByRole('heading', { name: 'This link does not work any more' })).toBeInTheDocument();
      expect(screen.getByText(/you already answered/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
      // Still kept out of search engines.
      expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
    });

    it('shows the same card when the link ends while the person is answering', async () => {
      vi.mocked(publicApi.answerReference).mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
      const { user } = await openPage();
      await user.click(await screen.findByRole('button', { name: 'No, I cannot confirm this' }));
      expect(await screen.findByRole('heading', { name: 'This link does not work any more' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    });

    it('keeps the form and shows the reason for any other problem, so the person can try again', async () => {
      const failure = new ApiError(429, 'rate_limited', 'slow down');
      vi.mocked(publicApi.answerReference).mockRejectedValue(failure);
      const { user } = await openPage();
      await user.click(await screen.findByRole('button', { name: 'No, I cannot confirm this' }));
      await waitFor(() => expect(useToast.getState().message).toBe(errorText(failure)));
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    });
  });

  describe('the language', () => {
    it('has one button for each language, written in that language, and the current one is pressed', async () => {
      await openPage();
      const group = within(await screen.findByRole('group', { name: 'Choose your language' }));
      expect(group.getAllByRole('button').map((b) => b.textContent)).toEqual(['বাংলা', 'English', 'Português']);
      expect(group.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
      expect(group.getByRole('button', { name: 'বাংলা' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('switches the whole page at once, with the same answer kept', async () => {
      const { user } = await openPage();
      await user.click(await screen.findByRole('button', { name: 'Colleague' }));
      await user.click(screen.getByRole('button', { name: 'Português' }));
      expect(await screen.findByRole('heading', { level: 1, name: /Rafi Ahmed/ })).not.toHaveTextContent('asked you to confirm a job');
      expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Português' })).toHaveAttribute('aria-pressed', 'true');
      // The chosen relation is still chosen (the form was not drawn again from nothing).
      expect(screen.getAllByRole('button', { pressed: true }).length).toBeGreaterThanOrEqual(2);
    });
  });
});
