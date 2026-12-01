import type { AuthResponse } from '@banglarmokh/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '@/lib/api/endpoints';
import { ApiError, tokens } from '@/lib/api/http';
import { useSession, type OtpContext } from '@/lib/session';
import { ME, renderApp } from '@/test-utils';
import { Login } from './Login';
import { Verify } from './Verify';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    authApi: { ...actual.authApi, requestOtp: vi.fn(), verifyOtp: vi.fn(), logout: vi.fn() },
    meApi: { ...actual.meApi, update: vi.fn() },
  };
});

function Pages() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/verify" element={<Verify />} />
      <Route path="/welcome" element={<p>welcome page</p>} />
    </Routes>
  );
}

const OTP: OtpContext = {
  country: 'PT',
  number: '912345678',
  display: '+351 912 345 678',
  challengeId: 'challenge-0001',
  resendAt: Date.now() + 42_000,
  expiresAt: Date.now() + 600_000,
};

const signedInAnswer = (over: Partial<AuthResponse> = {}): AuthResponse => ({ accessToken: 'access-token-1', expiresInSec: 900, isNewUser: false, user: ME, ...over });

beforeEach(() => {
  vi.mocked(authApi.requestOtp).mockReset();
  vi.mocked(authApi.verifyOtp).mockReset();
  localStorage.clear();
  tokens.set(null);
  useSession.setState({ status: 'anonymous', me: null, otp: null });
});

describe('Login (phone number)', () => {
  it('does not let you send the code until the number looks like a phone number', async () => {
    const user = userEvent.setup();
    await renderApp(<Pages />, '/login');
    const send = screen.getByRole('button', { name: 'Send code' });
    const box = screen.getByLabelText('Phone number');

    expect(send).toBeDisabled();
    await user.type(box, '9123');
    expect(send).toBeDisabled();
    await user.type(box, '45678');
    expect(send).toBeEnabled();
  });

  it('asks for a code, keeps the details for the next screen, and opens it', async () => {
    vi.mocked(authApi.requestOtp).mockResolvedValue({ challengeId: 'challenge-0001', resendInSec: 45, expiresInSec: 600 });
    const user = userEvent.setup();
    await renderApp(<Pages />, '/login');

    await user.type(screen.getByLabelText('Phone number'), ' 912 345 678 ');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    await waitFor(() => expect(authApi.requestOtp).toHaveBeenCalledWith({ country: 'PT', number: '912 345 678' }));
    expect(await screen.findByText('Enter the 6-digit code')).toBeInTheDocument();
    const otp = useSession.getState().otp;
    expect(otp).toMatchObject({ country: 'PT', challengeId: 'challenge-0001', display: '+351 912 345 678' });
    // The server says how long to wait, and the screen counts from that.
    expect(otp!.resendAt - Date.now()).toBeGreaterThan(40_000);
  });

  it('the Enter key sends it too, but never for a number that is too short', async () => {
    const user = userEvent.setup();
    await renderApp(<Pages />, '/login');
    await user.type(screen.getByLabelText('Phone number'), '123{Enter}');
    expect(authApi.requestOtp).not.toHaveBeenCalled();
  });

  it('switches between Portugal (+351) and Bangladesh (+880) and starts with an empty box', async () => {
    const user = userEvent.setup();
    await renderApp(<Pages />, '/login');
    const box = screen.getByLabelText('Phone number');
    await user.type(box, '912345678');

    await user.click(screen.getByRole('button', { name: /Change country code: \+351, Portugal/ }));

    expect(screen.getByRole('button', { name: /Change country code: \+880, Bangladesh/ })).toBeInTheDocument();
    expect(box).toHaveValue('');
  });

  it('shows the server answer in plain words when the code cannot be sent', async () => {
    vi.mocked(authApi.requestOtp).mockRejectedValue(new ApiError(429, 'rate_limited', 'Too many requests'));
    const user = userEvent.setup();
    await renderApp(<Pages />, '/login');
    await user.type(screen.getByLabelText('Phone number'), '912345678');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Enter the 6-digit code')).not.toBeInTheDocument();
    expect(useSession.getState().otp).toBeNull();
  });
});

describe('Verify (the 6-digit code)', () => {
  it('sends a person who has not asked for a code back to the phone screen', async () => {
    await renderApp(<Pages />, '/verify');
    expect(await screen.findByLabelText('Phone number')).toBeInTheDocument();
  });

  it('shows the number the code was sent to', async () => {
    useSession.setState({ otp: OTP });
    await renderApp(<Pages />, '/verify');
    expect(await screen.findByText('+351 912 345 678')).toBeInTheDocument();
  });

  it('only takes digits, at most six, and keeps the button off until all six are there', async () => {
    useSession.setState({ otp: OTP });
    vi.mocked(authApi.verifyOtp).mockReturnValue(new Promise(() => {})); // stays "checking"
    const user = userEvent.setup();
    await renderApp(<Pages />, '/verify');
    const box = screen.getByLabelText('Verification code');
    const verify = screen.getByRole('button', { name: 'Verify and continue' });

    await user.type(box, '12ab-3 4');
    expect(box).toHaveValue('1234');
    expect(verify).toBeDisabled();
    expect(authApi.verifyOtp).not.toHaveBeenCalled();

    await user.type(box, '5678');
    expect(box).toHaveValue('123456');
  });

  it('checks the code as soon as the sixth digit is typed, with the details of this request, and signs in', async () => {
    useSession.setState({ otp: OTP });
    vi.mocked(authApi.verifyOtp).mockResolvedValue(signedInAnswer());
    const user = userEvent.setup();
    await renderApp(<Pages />, '/verify');

    await user.type(screen.getByLabelText('Verification code'), '123456');

    await waitFor(() => expect(authApi.verifyOtp).toHaveBeenCalledTimes(1));
    expect(authApi.verifyOtp).toHaveBeenCalledWith({ country: 'PT', number: '912345678', challengeId: 'challenge-0001', code: '123456' });
    await waitFor(() => expect(useSession.getState().status).toBe('authenticated'));
    expect(useSession.getState().me?.id).toBe(ME.id);
    // The access token lives in memory only. The browser keeps just a harmless "has logged in before" hint.
    expect(tokens.get()).toBe('access-token-1');
    expect(localStorage.getItem('bm_has_session')).toBe('1');
    expect(JSON.stringify({ ...localStorage })).not.toContain('access-token-1');
    expect(useSession.getState().otp).toBeNull();
  });

  it('a wrong code shows an error, clears the boxes and does not sign in', async () => {
    useSession.setState({ otp: OTP });
    vi.mocked(authApi.verifyOtp).mockRejectedValue(new ApiError(401, 'invalid_code', 'Wrong code'));
    const user = userEvent.setup();
    await renderApp(<Pages />, '/verify');
    const box = screen.getByLabelText('Verification code');

    await user.type(box, '000000');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(box).toHaveValue('');
    expect(box).toHaveFocus();
    expect(useSession.getState().status).toBe('anonymous');
    expect(tokens.get()).toBeNull();
    expect(localStorage.getItem('bm_has_session')).toBeNull();
  });

  it('does not ask twice while the first check is still running', async () => {
    useSession.setState({ otp: OTP });
    vi.mocked(authApi.verifyOtp).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    await renderApp(<Pages />, '/verify');

    await user.type(screen.getByLabelText('Verification code'), '123456{Enter}');

    expect(authApi.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('counts down before a new code can be asked for', async () => {
    useSession.setState({ otp: OTP });
    await renderApp(<Pages />, '/verify');
    expect(await screen.findByText(/Resend code in 0:4\d/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend' })).toBeDisabled();
  });

  it('asks for a new code when the waiting time is over, and keeps the same phone number', async () => {
    useSession.setState({ otp: { ...OTP, resendAt: Date.now() - 1000 } });
    vi.mocked(authApi.requestOtp).mockResolvedValue({ challengeId: 'challenge-0002', resendInSec: 45, expiresInSec: 600 });
    const user = userEvent.setup();
    await renderApp(<Pages />, '/verify');

    await user.click(screen.getByRole('button', { name: 'Resend' }));

    await waitFor(() => expect(authApi.requestOtp).toHaveBeenCalledWith({ country: 'PT', number: '912345678' }));
    await waitFor(() => expect(useSession.getState().otp?.challengeId).toBe('challenge-0002'));
    expect(await screen.findByText('New code sent')).toBeInTheDocument();
  });

  it('shows the "development mode" code box only when the server sent a code (never in production)', async () => {
    useSession.setState({ otp: OTP });
    const view = await renderApp(<Pages />, '/verify');
    await screen.findByLabelText('Verification code');
    expect(screen.queryByText(/Development mode/)).not.toBeInTheDocument();
    view.unmount();

    useSession.setState({ otp: { ...OTP, devCode: '424242' } });
    await renderApp(<Pages />, '/verify');
    expect(await screen.findByText('Development mode: your code is 424242')).toBeInTheDocument();
  });

  it('the page tells people that nobody will ask for this code', async () => {
    useSession.setState({ otp: OTP });
    await renderApp(<Pages />, '/verify');
    expect(await screen.findByText(/We never ask for this code by phone or message/)).toBeInTheDocument();
  });
});

describe('the session store', () => {
  it('signing out clears the memory token, the hint and the person even when the server cannot be reached', async () => {
    vi.mocked(authApi.logout).mockRejectedValue(new ApiError(0, 'network', 'offline'));
    tokens.set('access-token-1');
    localStorage.setItem('bm_has_session', '1');
    useSession.setState({ status: 'authenticated', me: ME });

    await useSession.getState().signOut();

    expect(tokens.get()).toBeNull();
    expect(localStorage.getItem('bm_has_session')).toBeNull();
    expect(useSession.getState()).toMatchObject({ status: 'anonymous', me: null });
  });

  it('a new browser (no hint) does not even try to refresh', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    useSession.setState({ status: 'booting' });

    await useSession.getState().boot();

    expect(useSession.getState().status).toBe('anonymous');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
