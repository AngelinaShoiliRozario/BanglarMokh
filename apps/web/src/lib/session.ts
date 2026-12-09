import type { AuthResponse, Me } from '@banglarmokh/contracts';
import { create } from 'zustand';
import { setLang } from '@/i18n';
import { authApi, meApi, type Country } from './api/endpoints';
import { ApiError, refreshAccessToken, tokens } from './api/http';
import { queryClient } from './query-client';
import { clearRecentSearches } from './recent-searches';

/**
 * Who is logged in. Kept in memory only (the page can reload and boot() restores it from the refresh cookie).
 *
 * "bm_has_session" is only a hint saying "this browser logged in before", so a brand-new visitor does not
 * make a pointless refresh request. It holds no secret and gives no access.
 */
const HINT_KEY = 'bm_has_session';

function hasHint(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return true; // storage blocked: just try the refresh
  }
}
function setHint(on: boolean): void {
  try {
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    /* ignore */
  }
}

/** The login code request that is being completed (kept only between the Login and Verify screens). */
export interface OtpContext {
  country: Country;
  number: string;
  /** The number as shown on screen, for example "+351 912 345 678". */
  display: string;
  challengeId: string;
  resendAt: number;
  expiresAt: number;
  /** Only present when the API runs in development mode. */
  devCode?: string;
}

export type SessionStatus = 'booting' | 'offline' | 'anonymous' | 'authenticated';

interface SessionState {
  status: SessionStatus;
  me: Me | null;
  otp: OtpContext | null;
  boot: () => Promise<void>;
  startOtp: (ctx: OtpContext) => void;
  signedIn: (res: AuthResponse) => void;
  setMe: (me: Me) => void;
  /** The server said the login is over (for example it was used on another device and revoked). */
  expire: () => void;
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'booting',
  me: null,
  otp: null,

  boot: async () => {
    if (!hasHint()) {
      set({ status: 'anonymous' });
      return;
    }
    set({ status: 'booting' });
    const outcome = await refreshAccessToken();
    if (outcome === 'denied') {
      setHint(false);
      set({ status: 'anonymous', me: null });
      return;
    }
    if (outcome === 'offline') {
      set({ status: 'offline' });
      return;
    }
    try {
      const me = await meApi.get();
      setLang(me.uiLang);
      set({ status: 'authenticated', me });
    } catch (error) {
      if (error instanceof ApiError && error.isNetwork) {
        set({ status: 'offline' });
      } else {
        tokens.set(null);
        setHint(false);
        set({ status: 'anonymous', me: null });
      }
    }
  },

  startOtp: (ctx) => set({ otp: ctx }),

  signedIn: (res) => {
    tokens.set(res.accessToken);
    setHint(true);
    // A person who already has an account gets the language saved on that account.
    if (!res.isNewUser) setLang(res.user.uiLang);
    set({ status: 'authenticated', me: res.user, otp: null });
  },

  setMe: (me) => set({ me }),

  expire: () => {
    tokens.set(null);
    setHint(false);
    queryClient.clear();
    // What this person searched for stays on this phone, so the next person on a shared phone must not see it.
    clearRecentSearches();
    set({ status: 'anonymous', me: null, otp: null });
  },

  signOut: async () => {
    try {
      await authApi.logout();
    } catch {
      /* the cookie is cleared by the server when it can; the local session ends either way */
    }
    get().expire();
  },
}));

// If the server refuses to renew the login, send the person back to the start screen.
tokens.onSessionLost(() => useSession.getState().expire());
