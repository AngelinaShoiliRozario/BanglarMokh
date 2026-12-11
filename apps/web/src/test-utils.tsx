import type { Me, UserProfile } from '@banglarmokh/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { OverlayContext } from '@/components/layout/overlay';
import i18n from '@/i18n';
import { useSession } from '@/lib/session';

/** The person who is logged in during a test. */
export const ME: Me = {
  id: 'me-0000001',
  name: 'Rafi Ahmed',
  avatarUrl: null,
  city: 'Lisbon',
  nameBn: null,
  bio: '',
  district: 'Sylhet',
  area: null,
  speaks: null,
  coverUrl: null,
  trade: null,
  skills: [],
  languages: [],
  openToWork: { on: false, from: null, audience: 'employers' },
  trust: [{ level: 'phone', at: '2026-01-01T00:00:00.000Z' }],
  friendCount: 3,
  groupCount: 1,
  helpedCount: 0,
  relation: 'self',
  blockedByViewer: false,
  requestId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  uiLang: 'en',
  mentionAlerts: 'everyone',
  onboarded: true,
  workVisibility: 'friends',
};

/** Another person (a friend by default). */
export function profile(over: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'friend-0001',
    name: 'Rahim Uddin',
    avatarUrl: null,
    city: 'Lisbon',
    nameBn: null,
    bio: '',
    district: null,
    area: null,
    speaks: null,
    coverUrl: null,
    trade: null,
    skills: [],
    languages: [],
    openToWork: null,
    trust: [{ level: 'phone', at: '2026-01-01T00:00:00.000Z' }],
    friendCount: 5,
    groupCount: 2,
    helpedCount: 1,
    relation: 'friends',
    blockedByViewer: false,
    requestId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

/** Logs the test person in (the session lives in a small global store). */
export function loginAsMe(over: Partial<Me> = {}): void {
  useSession.setState({ status: 'authenticated', me: { ...ME, ...over }, otp: null });
}

/**
 * Draws a screen with the same helpers the real app gives it: the data cache, the router, the English texts and
 * the layer where pop-up sheets are drawn. The cache never retries, so a failed request shows its error at once.
 */
export async function renderApp(ui: ReactElement, route = '/') {
  await i18n.changeLanguage('en');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const root = document.createElement('div');
  document.body.appendChild(root);
  const view = render(
    <QueryClientProvider client={client}>
      <OverlayContext.Provider value={{ root, report: () => {} }}>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </OverlayContext.Provider>
    </QueryClientProvider>,
  );
  return { client, ...view };
}
