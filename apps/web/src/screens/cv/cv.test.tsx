import type { CreatedCvLink, CvDocument, CvLink, TrustPage as TrustPageData } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api/http';
import { profileApi, publicApi } from '@/lib/api/endpoints';
import { loginAsMe, renderApp } from '@/test-utils';
import { CvPage } from './CvPage';
import { CvPaper } from './CvPaper';
import { PublicCv } from './PublicCv';
import { TrustPage } from './TrustPage';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    profileApi: { ...actual.profileApi, cvDocument: vi.fn(), cvLinks: vi.fn(), createCvLink: vi.fn(), stopCvLink: vi.fn(), resetTrustCode: vi.fn() },
    publicApi: { cv: vi.fn(), trust: vi.fn() },
  };
});

const CODE = 'c'.repeat(32);
const TOKEN = 't'.repeat(32);

const DOC: CvDocument = {
  lang: 'pt',
  name: 'Rafi Ahmed',
  nameBn: 'রাফি আহমেদ',
  trade: 'Ajudante de cozinha',
  city: 'Lisbon',
  about: 'Cozinho e ajudo pessoas novas.',
  photoUrl: null,
  phone: null,
  languages: [
    { name: 'Bangla', level: 'native' },
    { name: 'Portuguese', level: 'a2' },
  ],
  skills: ['Cooking', 'Cleaning'],
  history: [{ title: 'Dishwasher', employer: 'Pastelaria Sol', city: 'Lisbon', startMonth: '2024-03', endMonth: null, confirmed: false }],
  training: [{ kind: 'training', title: 'HACCP', issuer: 'ACT Lisbon', year: 2024, validUntil: null }],
  ticks: [{ level: 'phone', at: '2026-01-01T00:00:00.000Z' }],
  trustCode: CODE,
  generatedAt: '2026-12-09T10:00:00.000Z',
};

const LINK: CvLink = {
  id: 'link-0000001',
  lang: 'pt',
  showPhoto: false,
  showTick: true,
  showPhone: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: '2099-12-08T10:00:00.000Z',
  opens: 2,
  active: true,
};

beforeEach(() => {
  for (const fn of [profileApi.cvDocument, profileApi.cvLinks, profileApi.createCvLink, profileApi.stopCvLink, profileApi.resetTrustCode, publicApi.cv, publicApi.trust]) vi.mocked(fn).mockReset();
  vi.mocked(profileApi.cvDocument).mockImplementation(async (q) => ({ ...DOC, lang: q.lang, ticks: q.tick ? DOC.ticks : [], trustCode: q.tick ? CODE : null }));
  vi.mocked(profileApi.cvLinks).mockResolvedValue({ items: [] });
  useToast.getState().clear();
  loginAsMe();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const meta of document.head.querySelectorAll('meta[name="robots"]')) meta.remove();
});

/* ---------------------------------------------------------------- the paper */

describe('the CV paper', () => {
  it('uses the headings of the language OF THE CV, not of the app (a Portuguese CV sent from an English app)', async () => {
    await renderApp(<CvPaper doc={DOC} />);
    const paper = screen.getByRole('article');
    expect(paper).toHaveAttribute('lang', 'pt');
    expect(within(paper).getByRole('heading', { name: 'Sobre mim' })).toBeInTheDocument();
    expect(within(paper).getByRole('heading', { name: 'Línguas' })).toBeInTheDocument();
    expect(within(paper).getByRole('heading', { name: 'Competências' })).toBeInTheDocument();
    expect(within(paper).getByRole('heading', { name: 'Experiência profissional' })).toBeInTheDocument();
    expect(within(paper).getByRole('heading', { name: 'Formação e licenças' })).toBeInTheDocument();
    // not a word of the English app on the paper
    expect(paper).not.toHaveTextContent('About me');
    expect(paper).not.toHaveTextContent('Work experience');
  });

  it('writes the language names, the levels and the months in the CV language', async () => {
    await renderApp(<CvPaper doc={DOC} />);
    const paper = screen.getByRole('article');
    expect(paper).toHaveTextContent('Bengali · Nativo');
    expect(paper).toHaveTextContent('Português · A2');
    expect(paper).toHaveTextContent('atualmente');
    expect(paper).toHaveTextContent('Pastelaria Sol');
  });

  it('can be written in Bangla, and then it shows the Bangla name and Bangla headings', async () => {
    await renderApp(<CvPaper doc={{ ...DOC, lang: 'bn' }} />);
    const paper = screen.getByRole('article');
    expect(paper).toHaveAttribute('lang', 'bn');
    expect(within(paper).getByText('রাফি আহমেদ')).toBeInTheDocument();
    expect(within(paper).getByRole('heading', { name: 'আমার সম্পর্কে' })).toBeInTheDocument();
    expect(within(paper).getByRole('heading', { name: 'কাজের অভিজ্ঞতা' })).toBeInTheDocument();
  });

  it('does not show the Bangla name on a Portuguese or an English CV (the reader may not read Bangla)', async () => {
    await renderApp(<CvPaper doc={DOC} />);
    expect(screen.queryByText('রাফি আহমেদ')).not.toBeInTheDocument();
  });

  it('shows no phone number unless the person typed one: it says "Contact through" the app instead', async () => {
    await renderApp(<CvPaper doc={DOC} />);
    expect(screen.getByRole('article')).toHaveTextContent('Contacto através do banglarmokh');
    expect(screen.getByRole('article').textContent).not.toMatch(/\+?\d[\d ]{7,}/);
  });

  it('shows the number the person typed for this paper', async () => {
    await renderApp(<CvPaper doc={{ ...DOC, phone: '+351 912 345 678' }} />);
    expect(screen.getByRole('article')).toHaveTextContent('+351 912 345 678');
    expect(screen.getByRole('article')).not.toHaveTextContent('Contacto através');
  });

  it('shows the checks with their day and a QR code that opens the check page, only when the ticks are on', async () => {
    await renderApp(<CvPaper doc={DOC} />);
    const paper = screen.getByRole('article');
    expect(paper).toHaveTextContent('Verificado pelo banglarmokh');
    expect(paper).toHaveTextContent('Telemóvel');
    expect(within(paper).getByRole('img', { name: 'Leia o código para verificar este CV' })).toBeInTheDocument();
  });

  it('has no checks line and no QR code when the ticks are off', async () => {
    await renderApp(<CvPaper doc={{ ...DOC, ticks: [], trustCode: null }} />);
    const paper = screen.getByRole('article');
    expect(paper).not.toHaveTextContent('Verificado pelo');
    expect(within(paper).queryByRole('img')).not.toBeInTheDocument();
  });

  it('writes what the person typed as plain text: a tag in a job title is shown as letters, never made into HTML', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await renderApp(<CvPaper doc={{ ...DOC, about: evil, history: [{ ...DOC.history[0]!, title: evil }] }} />);
    const paper = screen.getByRole('article');
    expect(paper.querySelector('img[src="x"]')).toBeNull();
    expect(paper.querySelectorAll('img')).toHaveLength(0);
    expect(paper).toHaveTextContent(evil);
  });

  it('says so when there is nothing on it yet', async () => {
    await renderApp(<CvPaper doc={{ ...DOC, trade: null, about: '', skills: [], languages: [], history: [], training: [], ticks: [], trustCode: null }} />);
    expect(screen.getByRole('article')).toHaveTextContent('Ainda não adicionado');
  });
});

/* ---------------------------------------------------------------- the CV page */

async function openCvPage() {
  await renderApp(
    <Routes>
      <Route path="/cv" element={<CvPage />} />
    </Routes>,
    '/cv',
  );
  return within(await screen.findByRole('region', { name: 'Preview of your CV' }));
}

describe('the CV page', () => {
  it('opens with the Portuguese CV, the checks on and the photo off, and asks for exactly that', async () => {
    const preview = await openCvPage();
    expect(await preview.findByRole('article')).toHaveAttribute('lang', 'pt');
    expect(profileApi.cvDocument).toHaveBeenCalledWith({ lang: 'pt', photo: false, tick: true });
    expect(screen.getByRole('button', { name: 'Português' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a new language asks the server for a new paper in that language', async () => {
    const user = userEvent.setup();
    const preview = await openCvPage();
    await preview.findByRole('article');
    await user.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(profileApi.cvDocument).toHaveBeenCalledWith({ lang: 'en', photo: false, tick: true }));
    expect(await preview.findByRole('heading', { name: 'About me' })).toBeInTheDocument();
  });

  it('the switches ask for the photo and for no checks; a missing photo is explained', async () => {
    const user = userEvent.setup();
    const preview = await openCvPage();
    await preview.findByRole('article');
    await user.click(screen.getByRole('switch', { name: 'Show my photo' }));
    await waitFor(() => expect(profileApi.cvDocument).toHaveBeenCalledWith({ lang: 'pt', photo: true, tick: true }));
    expect(await screen.findByText('You have no profile photo yet. Add one in Edit profile.')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Show my checks and a QR code' }));
    await waitFor(() => expect(profileApi.cvDocument).toHaveBeenCalledWith({ lang: 'pt', photo: true, tick: false }));
  });

  it('shows no phone number by default. A typed number goes on this paper only, and a bad one is refused', async () => {
    const user = userEvent.setup();
    const preview = await openCvPage();
    const paper = await preview.findByRole('article');
    expect(paper).toHaveTextContent('Contacto através do banglarmokh');

    await user.click(screen.getByRole('switch', { name: 'Show a phone number' }));
    const box = screen.getByLabelText('Phone number on the CV');
    await user.type(box, 'call me');
    expect(screen.getByRole('alert')).toHaveTextContent('Write a phone number, for example +351 912 345 678.');
    expect(screen.getByRole('button', { name: 'Share a private link' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
    expect(preview.getByRole('article')).toHaveTextContent('Contacto através do banglarmokh');

    await user.clear(box);
    await user.type(box, '+351 912 345 678');
    expect(preview.getByRole('article')).toHaveTextContent('+351 912 345 678');
    expect(screen.getByRole('button', { name: 'Share a private link' })).toBeEnabled();
    // The number is never sent to the server just by typing it: the paper is asked for without it.
    expect(profileApi.cvDocument).not.toHaveBeenCalledWith(expect.objectContaining({ phone: expect.anything() }));
  });

  it('turning the phone switch off again takes the number off the paper', async () => {
    const user = userEvent.setup();
    const preview = await openCvPage();
    await preview.findByRole('article');
    await user.click(screen.getByRole('switch', { name: 'Show a phone number' }));
    await user.type(screen.getByLabelText('Phone number on the CV'), '+351 912 345 678');
    expect(preview.getByRole('article')).toHaveTextContent('+351 912 345 678');
    await user.click(screen.getByRole('switch', { name: 'Show a phone number' }));
    expect(preview.getByRole('article')).not.toHaveTextContent('+351 912 345 678');
  });

  it('"Download PDF" opens the print window of the phone (nothing is sent to a server)', async () => {
    let fileName = '';
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      fileName = document.title;
    });
    const user = userEvent.setup();
    const preview = await openCvPage();
    await preview.findByRole('article');
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(useToast.getState().message).toBe('A print window opens. Choose “Save as PDF”.');
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(fileName).toBe('Curriculo_Rafi_Ahmed'); // the browser proposes this as the PDF name: letters only
    expect(profileApi.createCvLink).not.toHaveBeenCalled();
  });

  it('a profile with nothing in it gets a nudge to fill it in', async () => {
    vi.mocked(profileApi.cvDocument).mockResolvedValue({ ...DOC, trade: null, about: '', skills: [], languages: [], history: [], training: [], ticks: [], trustCode: null });
    await openCvPage();
    expect(await screen.findByRole('heading', { name: 'Your CV is almost empty' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile/edit');
  });

  it('shows the reason when the paper cannot be made, with a retry button', async () => {
    vi.mocked(profileApi.cvDocument).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await openCvPage();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('sharing a private link', () => {
  const MADE: CreatedCvLink = { link: LINK, token: TOKEN };

  async function openShare() {
    const user = userEvent.setup();
    const preview = await openCvPage();
    await preview.findByRole('article');
    await user.click(screen.getByRole('button', { name: 'Share a private link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share your CV' });
    return { user, dialog };
  }

  it('first asks how long and says what the link shows', async () => {
    const { dialog } = await openShare();
    expect(within(dialog).getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(dialog).toHaveTextContent('Name, trade, your “About you” text, skills, languages, jobs and training');
    expect(dialog).toHaveTextContent('Your checks and a QR code');
    expect(dialog).not.toHaveTextContent('Your photo');
    expect(dialog).not.toHaveTextContent('The phone number you typed');
    expect(profileApi.createCvLink).not.toHaveBeenCalled();
  });

  it('makes the link with exactly the choices on the page, then shows the address ONCE with WhatsApp, copy and a QR code', async () => {
    vi.mocked(profileApi.createCvLink).mockResolvedValue(MADE);
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: '30 days' }));
    await user.click(within(dialog).getByRole('button', { name: 'Make the link' }));

    expect(profileApi.createCvLink).toHaveBeenCalledWith({ lang: 'pt', days: 30, showPhoto: false, showTick: true, phone: null });
    const address = `${window.location.origin}/c/${TOKEN}`;
    expect(await within(dialog).findByDisplayValue(address)).toHaveAttribute('readonly');
    // The message is written in the language of the CV (Portuguese), not in the language of the app.
    expect(within(dialog).getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute('href', `https://wa.me/?text=${encodeURIComponent(`O meu CV: ${address}`)}`);
    expect(within(dialog).getByRole('img', { name: 'QR code of your private CV link' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('This address is shown only once.');
    expect(dialog).toHaveTextContent('Works until');
  });

  it('opens WhatsApp in a new tab without giving it the page (noopener)', async () => {
    vi.mocked(profileApi.createCvLink).mockResolvedValue(MADE);
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: 'Make the link' }));
    const wa = await within(dialog).findByRole('link', { name: 'Send on WhatsApp' });
    expect(wa).toHaveAttribute('target', '_blank');
    expect(wa.getAttribute('rel')).toContain('noopener');
    expect(wa.getAttribute('rel')).toContain('noreferrer');
  });

  it('"Copy link" puts the address in the clipboard and says so', async () => {
    vi.mocked(profileApi.createCvLink).mockResolvedValue(MADE);
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: 'Make the link' }));
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(await within(dialog).findByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(write).toHaveBeenCalledWith(`${window.location.origin}/c/${TOKEN}`));
    expect(useToast.getState().message).toBe('Link copied');
  });

  it('a number typed on the page goes into the link request, and the sheet says the number is shown', async () => {
    vi.mocked(profileApi.createCvLink).mockResolvedValue(MADE);
    const user = userEvent.setup();
    const preview = await openCvPage();
    await preview.findByRole('article');
    await user.click(screen.getByRole('switch', { name: 'Show a phone number' }));
    await user.type(screen.getByLabelText('Phone number on the CV'), '+351 912 345 678');
    await user.click(screen.getByRole('switch', { name: 'Show my photo' }));
    await user.click(screen.getByRole('button', { name: 'Share a private link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share your CV' });
    expect(dialog).toHaveTextContent('The phone number you typed');
    expect(dialog).toHaveTextContent('Your photo');
    await user.click(within(dialog).getByRole('button', { name: 'Make the link' }));
    expect(profileApi.createCvLink).toHaveBeenCalledWith({ lang: 'pt', days: 7, showPhoto: true, showTick: true, phone: '+351 912 345 678' });
  });

  it('the address is gone when the window is closed: sharing again makes a NEW link', async () => {
    vi.mocked(profileApi.createCvLink).mockResolvedValue(MADE);
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: 'Make the link' }));
    await within(dialog).findByDisplayValue(`${window.location.origin}/c/${TOKEN}`);
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByDisplayValue(`${window.location.origin}/c/${TOKEN}`)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Share a private link' }));
    const again = await screen.findByRole('dialog', { name: 'Share your CV' });
    expect(within(again).getByRole('button', { name: 'Make the link' })).toBeInTheDocument();
    expect(again.querySelector('input[readonly]')).toBeNull();
  });

  it('says so when the person already shares 10 links', async () => {
    vi.mocked(profileApi.createCvLink).mockRejectedValue(new ApiError(409, 'too_many_links', 'too many'));
    const { user, dialog } = await openShare();
    await user.click(within(dialog).getByRole('button', { name: 'Make the link' }));
    await waitFor(() => expect(useToast.getState().message).toBe('You already share 10 CV links. Stop sharing one first.'));
    expect(within(dialog).getByRole('button', { name: 'Make the link' })).toBeInTheDocument();
  });
});

describe('the links the person shared', () => {
  it('lists each link with its language, how many opened it and until when', async () => {
    vi.mocked(profileApi.cvLinks).mockResolvedValue({ items: [LINK] });
    await openCvPage();
    const list = await screen.findByRole('region', { name: 'Links you shared' });
    expect(list).toHaveTextContent('Português');
    expect(list).toHaveTextContent('Opened 2 times');
    expect(list).toHaveTextContent('Until Dec 8, 2099');
    expect(within(list).getByRole('button', { name: 'Stop sharing the Português link' })).toBeInTheDocument();
  });

  it('says so when no link was shared yet', async () => {
    await openCvPage();
    expect(await screen.findByText('You have not shared a link yet.')).toBeInTheDocument();
  });

  it('"Stop sharing" asks first, then the link stops, and the person is told', async () => {
    const user = userEvent.setup();
    vi.mocked(profileApi.cvLinks).mockResolvedValue({ items: [LINK] });
    vi.mocked(profileApi.stopCvLink).mockResolvedValue({ ok: true });
    await openCvPage();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing the Português link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Stop sharing this link?' });
    expect(dialog).toHaveTextContent('This link does not work any more');
    expect(profileApi.stopCvLink).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(profileApi.stopCvLink).toHaveBeenCalledWith('link-0000001'));
    await waitFor(() => expect(useToast.getState().message).toBe('Sharing stopped'));
  });

  it('"Cancel" in the question keeps the link', async () => {
    const user = userEvent.setup();
    vi.mocked(profileApi.cvLinks).mockResolvedValue({ items: [LINK] });
    await openCvPage();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing the Português link' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(profileApi.stopCvLink).not.toHaveBeenCalled();
  });

  it('a stopped link and a link whose time is over have no "Stop sharing" button and say what happened', async () => {
    vi.mocked(profileApi.cvLinks).mockResolvedValue({
      items: [
        { ...LINK, id: 'link-0000002', active: false, expiresAt: '2099-12-08T10:00:00.000Z', opens: 1 },
        { ...LINK, id: 'link-0000003', active: false, expiresAt: '2020-01-01T10:00:00.000Z', opens: 0 },
      ],
    });
    await openCvPage();
    const list = await screen.findByRole('region', { name: 'Links you shared' });
    expect(list).toHaveTextContent('Stopped');
    expect(list).toHaveTextContent('Time is over');
    expect(within(list).queryByRole('button', { name: /Stop sharing/ })).not.toBeInTheDocument();
  });
});

describe('the QR code on the paper', () => {
  it('has a "Make a new QR code" card only while the paper has a QR code', async () => {
    const user = userEvent.setup();
    await openCvPage();
    const card = await screen.findByRole('region', { name: 'QR code on your CV' });
    expect(card).toHaveTextContent('shows only your name and your checks');
    expect(within(card).getByRole('button', { name: 'Make a new QR code' })).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Show my checks and a QR code' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'QR code on your CV' })).not.toBeInTheDocument());
  });

  it('asks first, then makes the new code once, reloads the paper, and says the old codes stopped', async () => {
    const user = userEvent.setup();
    vi.mocked(profileApi.resetTrustCode).mockResolvedValue({ ok: true });
    await openCvPage();
    await user.click(await screen.findByRole('button', { name: 'Make a new QR code' }));
    const dialog = await screen.findByRole('dialog', { name: 'Make a new QR code?' });
    expect(dialog).toHaveTextContent('will stop working');
    expect(profileApi.resetTrustCode).not.toHaveBeenCalled();
    const loads = vi.mocked(profileApi.cvDocument).mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Make a new code' }));
    await waitFor(() => expect(profileApi.resetTrustCode).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useToast.getState().message).toBe('Done. The old QR codes stopped working.'));
    await waitFor(() => expect(vi.mocked(profileApi.cvDocument).mock.calls.length).toBeGreaterThan(loads)); // the paper shows the new code
  });

  it('"Cancel" keeps the code', async () => {
    const user = userEvent.setup();
    await openCvPage();
    await user.click(await screen.findByRole('button', { name: 'Make a new QR code' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(profileApi.resetTrustCode).not.toHaveBeenCalled();
  });

  it('tells the person when it did not work, and keeps the paper', async () => {
    const user = userEvent.setup();
    vi.mocked(profileApi.resetTrustCode).mockRejectedValue(new ApiError(429, 'rate_limited', 'slow down'));
    const preview = await openCvPage();
    await user.click(await screen.findByRole('button', { name: 'Make a new QR code' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Make a new code' }));
    await waitFor(() => expect(useToast.getState().message).not.toBe(''));
    expect(useToast.getState().message).not.toBe('Done. The old QR codes stopped working.');
    expect(await preview.findByRole('article')).toBeInTheDocument();
  });
});

/* ---------------------------------------------------------------- the pages that open without login */

function renderPublic(path: string) {
  return renderApp(
    <Routes>
      <Route path="/c/:token" element={<PublicCv />} />
      <Route path="/v/:code" element={<TrustPage />} />
    </Routes>,
    path,
  );
}

describe('a private CV link (/c/:token) opened by an employer', () => {
  beforeEach(() => {
    // An employer has no account: nobody is logged in.
    vi.mocked(publicApi.cv).mockResolvedValue({ ...DOC, phone: '+351 912 345 678' });
  });

  it('shows the CV, in the language of the CV, with the name of the person and a private note', async () => {
    await renderPublic(`/c/${TOKEN}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Rafi Ahmed shared this CV with you.' })).toBeInTheDocument();
    expect(publicApi.cv).toHaveBeenCalledWith(TOKEN);
    expect(screen.getAllByRole('article')[0]).toHaveAttribute('lang', 'pt');
    expect(screen.getByText('This is a private link. Please do not pass it on.')).toBeInTheDocument();
    expect(screen.getAllByText(/\+351 912 345 678/).length).toBeGreaterThan(0);
  });

  it('asks the server for the CV only once per opening (every load counts as one "open")', async () => {
    await renderPublic(`/c/${TOKEN}`);
    await screen.findByRole('heading', { level: 1, name: /shared this CV/ });
    expect(publicApi.cv).toHaveBeenCalledTimes(1);
  });

  it('tells search engines to keep away and puts no name in the tab title, and puts both back when the page is closed', async () => {
    const before = document.title;
    const { unmount } = await renderPublic(`/c/${TOKEN}`);
    await screen.findByRole('heading', { level: 1, name: /shared this CV/ });
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
    expect(document.title).toBe('A CV shared with you');
    expect(document.title).not.toContain('Rafi');
    unmount();
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
    expect(document.title).toBe(before);
  });

  it('"Download PDF" opens the print window, and the PDF is named after the person and the language of the paper', async () => {
    let fileName = '';
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      fileName = document.title;
    });
    const user = userEvent.setup();
    await renderPublic(`/c/${TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(fileName).toBe('Curriculo_Rafi_Ahmed');
  });

  it('a link that does not work (old, stopped or never made) says one plain sentence and shows no CV', async () => {
    vi.mocked(publicApi.cv).mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
    await renderPublic(`/c/${TOKEN}`);
    expect(await screen.findByRole('heading', { name: 'This link does not work any more' })).toBeInTheDocument();
    expect(screen.getByText('The time is over, or the person stopped sharing. Ask them to send a new link.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).not.toBeInTheDocument();
    // Still kept out of search engines.
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
  });

  it('a network problem is not told as "gone": the employer can try again', async () => {
    vi.mocked(publicApi.cv).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await renderPublic(`/c/${TOKEN}`);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('This link does not work any more')).not.toBeInTheDocument();
  });

  it('works for a person who is not logged in (no session needed)', async () => {
    const { useSession } = await import('@/lib/session');
    useSession.setState({ status: 'anonymous', me: null, otp: null });
    await renderPublic(`/c/${TOKEN}`);
    expect(await screen.findByRole('heading', { level: 1, name: /shared this CV/ })).toBeInTheDocument();
  });
});

describe('the page behind the QR code (/v/:code)', () => {
  const PAGE: TrustPageData = {
    name: 'Rafi Ahmed',
    ticks: [
      { level: 'phone', at: '2026-01-01T00:00:00.000Z' },
      { level: 'id', at: '2026-03-05T00:00:00.000Z' },
    ],
  };

  it('shows the name, every check with its day and what it means, and the honest note', async () => {
    vi.mocked(publicApi.trust).mockResolvedValue(PAGE);
    await renderPublic(`/v/${CODE}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Checks on Rafi Ahmed' })).toBeInTheDocument();
    expect(publicApi.trust).toHaveBeenCalledWith(CODE);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Phone');
    expect(items[0]).toHaveTextContent('Jan 1, 2026');
    expect(items[1]).toHaveTextContent('ID');
    expect(items[1]).toHaveTextContent('Mar 5, 2026');
    expect(screen.getByText(/Never pay money to get a job/)).toBeInTheDocument();
    expect(screen.getByText('This page shows only the name and what was checked. It never shows papers or numbers.')).toBeInTheDocument();
  });

  it('says "No checks yet." when nothing was checked', async () => {
    vi.mocked(publicApi.trust).mockResolvedValue({ name: 'Rafi Ahmed', ticks: [] });
    await renderPublic(`/v/${CODE}`);
    expect(await screen.findByText('No checks yet.')).toBeInTheDocument();
  });

  it('an unknown or old code says one plain sentence', async () => {
    vi.mocked(publicApi.trust).mockRejectedValue(new ApiError(404, 'not_found', 'nope'));
    await renderPublic(`/v/${CODE}`);
    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeInTheDocument();
  });

  it('is kept out of search engines and has a title without a name', async () => {
    vi.mocked(publicApi.trust).mockResolvedValue(PAGE);
    await renderPublic(`/v/${CODE}`);
    await screen.findByRole('heading', { level: 1 });
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
    expect(document.title).toBe('Checks on a profile');
  });
});

describe('the public pages and the app routes', () => {
  it('the address helpers make the same addresses the server uses', async () => {
    const { paths } = await import('@/lib/paths');
    expect(paths.cv).toBe('/cv');
    expect(paths.publicCv(TOKEN)).toBe(`/c/${TOKEN}`);
    expect(paths.trust(CODE)).toBe(`/v/${CODE}`);
  });
});
