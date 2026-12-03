import type { Cv } from '@banglarmokh/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { cvApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import i18n from '@/i18n';
import { loginAsMe, renderApp } from '@/test-utils';
import { CvBuilder } from './CvBuilder';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, cvApi: { get: vi.fn(), put: vi.fn() } };
});

const CV: Cv = { fullName: 'Rafi Ahmed', phone: '+351 912 345 678', legalStatus: 'NIF & NISS Ready', city: 'Lisbon', skills: 'Kitchen helper', updatedAt: '2026-12-01T10:00:00.000Z' };
const ADDRESS_ERROR = 'Write a phone number, for example +351 912 345 678.';

async function openBuilder(saved: Cv | null = CV) {
  const user = userEvent.setup();
  vi.mocked(cvApi.get).mockResolvedValue({ cv: saved });
  await renderApp(<CvBuilder />);
  await screen.findByLabelText('Full Name');
  return user;
}

/** Replaces what is in a box (a person selects everything and types over it). */
async function fill(user: ReturnType<typeof userEvent.setup>, label: string, text: string) {
  const box = screen.getByLabelText(label);
  await user.clear(box);
  if (text) await user.type(box, text);
}

beforeEach(() => {
  vi.mocked(cvApi.get).mockReset();
  vi.mocked(cvApi.put).mockReset();
  vi.mocked(cvApi.put).mockImplementation(async (body) => ({ ...body, updatedAt: '2026-12-02T10:00:00.000Z' }));
  useToast.getState().clear();
  document.title = 'banglarmokh';
  loginAsMe();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.title = '';
});

describe('CV builder: the boxes', () => {
  it('shows a loading state first', async () => {
    vi.mocked(cvApi.get).mockReturnValue(new Promise(() => {}));
    await renderApp(<CvBuilder />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows an error with a retry button when the CV cannot be loaded', async () => {
    const user = userEvent.setup();
    vi.mocked(cvApi.get).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    vi.mocked(cvApi.get).mockResolvedValue({ cv: CV });
    await renderApp(<CvBuilder />);
    await user.click(await screen.findByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByLabelText('Full Name')).toHaveValue('Rafi Ahmed');
  });

  it('starts with the saved CV', async () => {
    await openBuilder();
    expect(screen.getByLabelText('Full Name')).toHaveValue('Rafi Ahmed');
    expect(screen.getByLabelText('PT Phone')).toHaveValue('+351 912 345 678');
    expect(screen.getByLabelText('NIF / Legal Status')).toHaveValue('NIF & NISS Ready');
    expect(screen.getByLabelText('City')).toHaveValue('Lisbon');
    expect(screen.getByLabelText('Skills & Role')).toHaveValue('Kitchen helper');
  });

  it('without a saved CV it starts with the name and the city of the profile, and nothing else', async () => {
    await openBuilder(null);
    expect(screen.getByLabelText('Full Name')).toHaveValue('Rafi Ahmed');
    expect(screen.getByLabelText('City')).toHaveValue('Lisbon');
    expect(screen.getByLabelText('PT Phone')).toHaveValue('');
    expect(screen.getByLabelText('Skills & Role')).toHaveValue('');
  });

  it('the privacy line says never to write bank, card, passport or tax numbers', async () => {
    await openBuilder();
    expect(screen.getByText(/Never write bank, card, passport or tax numbers here\./)).toBeInTheDocument();
  });
});

describe('CV builder: the live preview', () => {
  it('changes while you type, and keeps the Portuguese headings', async () => {
    const user = await openBuilder();
    await fill(user, 'Skills & Role', 'Welder, 3 years');
    const preview = screen.getByText('Portuguese headings').closest('div')!.parentElement!;
    expect(within(preview).getByRole('heading', { name: 'Rafi Ahmed' })).toBeInTheDocument();
    expect(preview).toHaveTextContent('Competências: Welder, 3 years');
    expect(preview).toHaveTextContent('Situação legal: NIF & NISS Ready');
    expect(preview).toHaveTextContent('📍 Lisbon • 📞 +351 912 345 678');
  });

  it('the headings stay Portuguese when the app is in another language, because Portuguese employers read the CV', async () => {
    await openBuilder();
    await act(async () => {
      await i18n.changeLanguage('bn');
    });
    expect(document.body).toHaveTextContent('Situação legal: NIF & NISS Ready');
    expect(document.body).toHaveTextContent('Competências: Kitchen helper');
    await act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  it('leaves out a line when its box is empty, and shows a hint when every box is empty', async () => {
    const user = await openBuilder();
    await fill(user, 'NIF / Legal Status', '');
    expect(document.body).not.toHaveTextContent('Situação legal');
    for (const label of ['Full Name', 'PT Phone', 'City', 'Skills & Role']) await fill(user, label, '');
    expect(screen.getByText('Your CV shows here while you type.')).toBeInTheDocument();
  });
});

describe('CV builder: checks before saving', () => {
  it('a box shows its problem only after the person has left it', async () => {
    const user = await openBuilder();
    await fill(user, 'Full Name', 'R');
    expect(screen.queryByText('Write your full name (at least 2 letters).')).not.toBeInTheDocument();
    await user.tab();
    expect(await screen.findByText('Write your full name (at least 2 letters).')).toBeInTheDocument();
    expect(screen.getByLabelText('Full Name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('"Save CV" with a bad box sends nothing and shows every problem at once', async () => {
    const user = await openBuilder(null);
    await fill(user, 'Full Name', '');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    expect(cvApi.put).not.toHaveBeenCalled();
    expect(screen.getByText('Write your full name (at least 2 letters).')).toBeInTheDocument();
    expect(screen.getByText(ADDRESS_ERROR)).toBeInTheDocument();
    expect(screen.getByText('Write your skills (at least 2 letters).')).toBeInTheDocument();
  });

  it.each(['+351 912 345 678', '912345678', '(21) 123-4567', '00351912345678'])('accepts the phone number "%s"', async (phone) => {
    const user = await openBuilder();
    await fill(user, 'PT Phone', phone);
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    await waitFor(() => expect(cvApi.put).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(ADDRESS_ERROR)).not.toBeInTheDocument();
  });

  it.each(['12345', 'abc', 'call me', '++351912345', '12+3456789', '<script>'])('refuses the phone number "%s"', async (phone) => {
    const user = await openBuilder();
    await fill(user, 'PT Phone', phone);
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    expect(await screen.findByText(ADDRESS_ERROR)).toBeInTheDocument();
    expect(cvApi.put).not.toHaveBeenCalled();
  });
});

describe('CV builder: saving', () => {
  it('sends trimmed values and says "CV saved."', async () => {
    const user = await openBuilder(null);
    await fill(user, 'Full Name', '  Rafi Ahmed  ');
    await fill(user, 'PT Phone', ' +351 912 345 678 ');
    await fill(user, 'NIF / Legal Status', ' NIF ready ');
    await fill(user, 'City', ' Lisbon ');
    await fill(user, 'Skills & Role', ' Kitchen helper ');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    await waitFor(() =>
      expect(cvApi.put).toHaveBeenCalledWith({ fullName: 'Rafi Ahmed', phone: '+351 912 345 678', legalStatus: 'NIF ready', city: 'Lisbon', skills: 'Kitchen helper' }),
    );
    expect(useToast.getState().message).toBe('CV saved.');
  });

  it('the legal status is optional', async () => {
    const user = await openBuilder();
    await fill(user, 'NIF / Legal Status', '');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    await waitFor(() => expect(cvApi.put).toHaveBeenCalledWith(expect.objectContaining({ legalStatus: '' })));
  });

  it('shows the reason when the server refuses, and keeps what was typed', async () => {
    const user = await openBuilder();
    vi.mocked(cvApi.put).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await fill(user, 'Skills & Role', 'Welder');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(screen.getByLabelText('Skills & Role')).toHaveValue('Welder');
  });

  it('a double tap on Save sends once', async () => {
    const user = await openBuilder();
    let finish: (v: Cv) => void = () => {};
    vi.mocked(cvApi.put).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const save = screen.getByRole('button', { name: 'Save CV' });
    await user.click(save);
    await user.click(save);
    expect(cvApi.put).toHaveBeenCalledTimes(1);
    finish(CV);
    await waitFor(() => expect(useToast.getState().message).toBe('CV saved.'));
  });

  it('nothing is sent while the person only types (only the Save button sends)', async () => {
    const user = await openBuilder();
    await fill(user, 'Skills & Role', 'Welder');
    expect(cvApi.put).not.toHaveBeenCalled();
  });
});

describe('CV builder: print / PDF', () => {
  it('refuses to print a CV with a bad box and shows the problems', async () => {
    const user = await openBuilder();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await fill(user, 'PT Phone', 'abc');
    await user.click(screen.getByRole('button', { name: /Download \/ Print Portuguese PDF CV/ }));
    expect(print).not.toHaveBeenCalled();
    expect(await screen.findByText(ADDRESS_ERROR)).toBeInTheDocument();
  });

  it('opens the print window, names the PDF after the person, and gives the page its own title back afterwards', async () => {
    const user = await openBuilder();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: /Download \/ Print Portuguese PDF CV/ }));
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.title).toBe('Curriculo_Rafi_Ahmed');
    expect(useToast.getState().message).toBe('A print window opens. Choose “Save as PDF”.');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('banglarmokh');
  });

  it('the file name keeps only letters and numbers: no slashes, dots, quotes or tags (security)', async () => {
    const user = await openBuilder();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    await fill(user, 'Full Name', 'Ra/fi "<b>" ../..\\x');
    await user.click(screen.getByRole('button', { name: /Download \/ Print Portuguese PDF CV/ }));
    expect(document.title).toBe('Curriculo_Ra_fi_b_x');
    expect(document.title).toMatch(/^Curriculo_[\p{L}\p{M}\p{N}_]+$/u);
    for (const bad of ['/', '\\', '.', '"', '<', '>']) expect(document.title).not.toContain(bad);
  });

  it('keeps letters from other scripts, with their vowel signs and accents (a Bangla or Portuguese name is not damaged)', async () => {
    const user = await openBuilder();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const download = () => user.click(screen.getByRole('button', { name: /Download \/ Print Portuguese PDF CV/ }));
    await fill(user, 'Full Name', 'João রফি');
    await download();
    expect(document.title).toBe('Curriculo_João_রফি');
    // An accent typed as a separate mark (a + ~) must survive too.
    await fill(user, 'Full Name', 'João Silva');
    await download();
    expect(document.title).toBe('Curriculo_João_Silva');
  });

  it('a name made only of symbols still gives a harmless file name', async () => {
    const user = await openBuilder();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    await fill(user, 'Full Name', '!!');
    await user.click(screen.getByRole('button', { name: /Download \/ Print Portuguese PDF CV/ }));
    expect(document.title).toBe('Curriculo');
  });

  it('draws a plain copy for paper outside the app, hidden on screen, with fixed Portuguese headings', async () => {
    await openBuilder();
    const paper = document.body.querySelector('.cv-print');
    expect(paper).not.toBeNull();
    expect(paper).toHaveAttribute('aria-hidden', 'true');
    expect(paper?.parentElement).toBe(document.body);
    expect(paper).toHaveTextContent('Currículo Vitae');
    expect(paper).toHaveTextContent('Contacto: +351 912 345 678');
    expect(paper).toHaveTextContent('Cidade: Lisbon');
    expect(paper).toHaveTextContent('Situação legal: NIF & NISS Ready');
    expect(paper).toHaveTextContent('Competências: Kitchen helper');
  });

  it('what is typed is only ever text: a tag in a box never becomes a real tag (security)', async () => {
    const user = await openBuilder();
    await fill(user, 'Full Name', '<img src=x onerror=alert(1)>');
    await fill(user, 'Skills & Role', '<script>alert(2)</script>');
    expect(document.body.querySelector('img[src="x"]')).toBeNull();
    expect(document.body.querySelector('script')).toBeNull();
    expect(document.body.querySelector('.cv-print')).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(document.body.querySelector('.cv-print')).toHaveTextContent('<script>alert(2)</script>');
  });
});
