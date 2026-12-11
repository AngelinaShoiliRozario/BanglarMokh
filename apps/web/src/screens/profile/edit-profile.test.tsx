import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { meApi } from '@/lib/api/endpoints';
import { ME, loginAsMe, renderApp } from '@/test-utils';
import { EditProfile } from './EditProfile';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, meApi: { ...actual.meApi, update: vi.fn() } };
});

async function openEdit(over: Parameters<typeof loginAsMe>[0] = {}) {
  loginAsMe(over);
  await renderApp(
    <Routes>
      <Route path="/profile/edit" element={<EditProfile />} />
      <Route path="/profile" element={<p>my profile page</p>} />
    </Routes>,
    '/profile/edit',
  );
  await screen.findByRole('heading', { name: 'Your work' });
  return userEvent.setup();
}

const save = () => screen.getByRole('button', { name: 'Save' });

beforeEach(() => {
  vi.mocked(meApi.update).mockReset();
  vi.mocked(meApi.update).mockImplementation(async (body) => ({ ...ME, ...body }) as never);
  useToast.getState().clear();
});

describe('Edit profile: "Your work"', () => {
  it('has the trade, skills, languages, "open to work" and the audience, filled from the profile', async () => {
    await openEdit({ trade: 'Kitchen helper', skills: ['Cooking'], languages: [{ name: 'Bangla', level: 'native' }] });
    expect(screen.getByLabelText('Your trade')).toHaveValue('Kitchen helper');
    expect(screen.getByText('Cooking')).toBeInTheDocument();
    expect(screen.getByText('Bangla · Native')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Open to work' })).not.toBeChecked();
    expect(screen.getByRole('group', { name: 'Who can see your work details?' })).toBeInTheDocument();
    // The old free-text "Speaks" box is gone: languages are picked with a level now.
    expect(screen.queryByLabelText(/^Speaks/)).not.toBeInTheDocument();
  });

  it('does not send anything when nothing changed: it just goes back to the profile', async () => {
    const user = await openEdit();
    await user.click(save());
    expect(await screen.findByText('my profile page')).toBeInTheDocument();
    expect(meApi.update).not.toHaveBeenCalled();
  });

  it('sends only what changed', async () => {
    const user = await openEdit();
    await user.type(screen.getByLabelText('Your trade'), 'Cook');
    await user.type(screen.getByLabelText('Skills'), 'Cooking');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(save());
    await waitFor(() => expect(meApi.update).toHaveBeenCalledTimes(1));
    expect(meApi.update).toHaveBeenCalledWith({ trade: 'Cook', skills: ['Cooking'] });
    expect(await screen.findByText('my profile page')).toBeInTheDocument();
    expect(useToast.getState().message).toBe('Profile saved');
  });

  it('a trade of one letter cannot be saved (an empty trade is fine)', async () => {
    const user = await openEdit();
    await user.type(screen.getByLabelText('Your trade'), 'C');
    expect(save()).toBeDisabled();
    await user.clear(screen.getByLabelText('Your trade'));
    expect(save()).toBeEnabled();
  });

  it('clearing the trade sends null, so the line under the name goes away', async () => {
    const user = await openEdit({ trade: 'Kitchen helper' });
    await user.clear(screen.getByLabelText('Your trade'));
    await user.click(save());
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ trade: null }));
  });
});

describe('Edit profile: skills', () => {
  it('Enter adds a skill and does NOT send the whole form', async () => {
    const user = await openEdit();
    await user.type(screen.getByLabelText('Skills'), 'Forklift{Enter}');
    expect(screen.getByText('Forklift')).toBeInTheDocument();
    expect(screen.getByLabelText('Skills')).toHaveValue('');
    expect(meApi.update).not.toHaveBeenCalled();
  });

  it('refuses a skill of one letter and a skill that is already there (any capital letters)', async () => {
    const user = await openEdit({ skills: ['Cooking'] });
    await user.type(screen.getByLabelText('Skills'), 'x');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await user.clear(screen.getByLabelText('Skills'));
    await user.type(screen.getByLabelText('Skills'), 'cooking');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it('removes a skill with its own button', async () => {
    const user = await openEdit({ skills: ['Cooking', 'Cleaning'] });
    await user.click(screen.getByRole('button', { name: 'Remove Cooking' }));
    expect(screen.queryByText('Cooking')).not.toBeInTheDocument();
    expect(screen.getByText('Cleaning')).toBeInTheDocument();
  });

  it('allows at most 12 skills, and says so', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `Skill ${i + 1}`);
    await openEdit({ skills: twelve });
    expect(screen.getByLabelText('Skills')).toBeDisabled();
    expect(screen.getByText('You can add up to 12 skills.')).toBeInTheDocument();
  });

  it('every remove button has a 44px tap area', async () => {
    await openEdit({ skills: ['Cooking'] });
    expect(screen.getByRole('button', { name: 'Remove Cooking' }).className).toContain('h-11');
  });
});

describe('Edit profile: languages', () => {
  it('adds a language with its level, and sends the list', async () => {
    const user = await openEdit();
    await user.selectOptions(screen.getByLabelText('Language'), 'Portuguese');
    await user.selectOptions(screen.getByLabelText('Level'), 'a2');
    await user.click(screen.getByRole('button', { name: 'Add a language' }));
    expect(screen.getByText('Portuguese · A2')).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ languages: [{ name: 'Portuguese', level: 'a2' }] }));
  });

  it('the same language cannot be added twice', async () => {
    const user = await openEdit({ languages: [{ name: 'Bangla', level: 'native' }] });
    await user.selectOptions(screen.getByLabelText('Language'), 'Bangla');
    expect(screen.getByRole('button', { name: 'Add a language' })).toBeDisabled();
  });

  it('a language that is not on the list can be typed, and is kept exactly as typed', async () => {
    const user = await openEdit();
    await user.selectOptions(screen.getByLabelText('Language'), 'Another language');
    await user.type(screen.getByLabelText('Another language', { selector: 'input' }), 'Sylheti{Enter}');
    expect(screen.getByText(/Sylheti · B1/)).toBeInTheDocument();
    expect(meApi.update).not.toHaveBeenCalled();
  });

  it('removes a language', async () => {
    const user = await openEdit({ languages: [{ name: 'Bangla', level: 'native' }] });
    await user.click(screen.getByRole('button', { name: 'Remove Bangla · Native' }));
    expect(screen.queryByText('Bangla · Native')).not.toBeInTheDocument();
  });

  it('allows at most 6 languages: the add box goes away', async () => {
    const six = ['Bangla', 'English', 'Portuguese', 'Hindi', 'Urdu', 'Arabic'].map((name) => ({ name, level: 'b1' as const }));
    await openEdit({ languages: six });
    expect(screen.queryByRole('button', { name: 'Add a language' })).not.toBeInTheDocument();
    expect(screen.getByText('You can add up to 6 languages.')).toBeInTheDocument();
  });
});

describe('Edit profile: "Open to work" and who can see it', () => {
  it('the day and the audience appear only when the switch is on; the audience starts with employers only', async () => {
    const user = await openEdit();
    expect(screen.queryByLabelText('From which day? (optional)')).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Open to work' }));
    expect(screen.getByLabelText('From which day? (optional)')).toBeInTheDocument();
    const audience = screen.getByRole('group', { name: 'Who can see this?' });
    expect(within(audience).getByRole('button', { name: 'Verified employers only' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('sends "open to work" with the day and the audience the person chose', async () => {
    const user = await openEdit();
    await user.click(screen.getByRole('switch', { name: 'Open to work' }));
    await user.type(screen.getByLabelText('From which day? (optional)'), '2027-01-10');
    await user.click(within(screen.getByRole('group', { name: 'Who can see this?' })).getByRole('button', { name: 'Nobody' }));
    await user.click(save());
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ openToWork: { on: true, from: '2027-01-10', audience: 'nobody' } }));
  });

  it('turning it off again sends the day as null', async () => {
    const user = await openEdit({ openToWork: { on: true, from: '2027-01-10', audience: 'everyone' } });
    await user.click(screen.getByRole('switch', { name: 'Open to work' }));
    await user.click(save());
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ openToWork: { on: false, from: null, audience: 'everyone' } }));
  });

  it('the work card is for friends only until the person chooses "Everyone", and the note under the form tells the truth', async () => {
    const user = await openEdit();
    const group = screen.getByRole('group', { name: 'Who can see your work details?' });
    expect(within(group).getByRole('button', { name: 'Friends only' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Everybody can see your name, photo and city. Only friends can see the rest. Nobody can see your phone number.')).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: 'Everyone' }));
    expect(screen.getByText('Everybody can see your name, photo, city and work details. Only friends can see the rest. Nobody can see your phone number.')).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(meApi.update).toHaveBeenCalledWith({ workVisibility: 'everyone' }));
  });
});
