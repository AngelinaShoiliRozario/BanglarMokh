import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSession } from '@/lib/session';
import { ME, loginAsMe, renderApp } from '@/test-utils';
import { PublicOnly, RequireAuth, RequireProfile } from './guards';

function Pages() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/welcome" element={<p>welcome page</p>} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/setup" element={<p>setup page</p>} />
        <Route element={<RequireProfile />}>
          <Route path="/" element={<p>home page</p>} />
          <Route path="/profile" element={<p>profile page</p>} />
        </Route>
      </Route>
    </Routes>
  );
}

const at = (route: string) => renderApp(<Pages />, route);

beforeEach(() => {
  useSession.setState({ status: 'anonymous', me: null, otp: null });
});

describe('route guards', () => {
  it('sends a visitor who is not logged in to the welcome page', async () => {
    await at('/profile');
    expect(await screen.findByText('welcome page')).toBeInTheDocument();
  });

  it('shows the welcome page to a visitor', async () => {
    await at('/welcome');
    expect(await screen.findByText('welcome page')).toBeInTheDocument();
  });

  it('keeps people out of the app while the login is being checked', async () => {
    useSession.setState({ status: 'booting' });
    await at('/profile');
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('profile page')).not.toBeInTheDocument();
  });

  it('shows a retry button when the server cannot be reached', async () => {
    useSession.setState({ status: 'offline' });
    await at('/');
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
    expect(screen.queryByText('home page')).not.toBeInTheDocument();
  });

  it('lets a logged-in person with a finished profile into the app', async () => {
    loginAsMe();
    await at('/profile');
    expect(await screen.findByText('profile page')).toBeInTheDocument();
  });

  it('sends a logged-in person away from the welcome page', async () => {
    loginAsMe();
    await at('/welcome');
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('sends a new person to finish the profile first (name and city)', async () => {
    useSession.setState({ status: 'authenticated', me: { ...ME, onboarded: false } });
    await at('/profile');
    expect(await screen.findByText('setup page')).toBeInTheDocument();
  });

  it('also sends a new person who opens the welcome page to the profile setup', async () => {
    useSession.setState({ status: 'authenticated', me: { ...ME, onboarded: false } });
    await at('/welcome');
    expect(await screen.findByText('setup page')).toBeInTheDocument();
  });
});
