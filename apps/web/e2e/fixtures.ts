import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

export { expect };

const WEB = `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`;

/** The demo people made by the API seed (apps/api/src/db/seed.ts). Every number is a Portuguese number. */
export const PEOPLE = {
  rafi: '912000001',
  tanvir: '912000002',
  nusrat: '912000003',
  farhana: '912000004',
  imran: '912000005',
  jannat: '912000006',
  arif: '912000007',
  rahim: '912000008',
  sumaiya: '912000009',
  shafiq: '912000010',
} as const;
export type Who = keyof typeof PEOPLE;
export type Lang = 'en' | 'bn' | 'pt';

export interface Screen {
  width: number;
  height: number;
}
export const PHONE: Screen = { width: 390, height: 844 };
export const MEDIUM_PHONE: Screen = { width: 360, height: 780 };
export const SMALL_PHONE: Screen = { width: 320, height: 640 };

/** One signed-in browser window per person, kept for the whole run: the refresh cookie turns over at every page load, so one login is shared. */
const windows = new Map<Who, BrowserContext>();

const headers = { Origin: WEB };

async function accessToken(context: BrowserContext): Promise<string> {
  const res = await context.request.post(`${WEB}/v1/auth/refresh`, { headers });
  expect(res.ok(), 'refresh').toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function signIn(context: BrowserContext, who: Who): Promise<void> {
  const number = PEOPLE[who];
  const asked = await context.request.post(`${WEB}/v1/auth/otp/request`, { data: { country: 'PT', number }, headers });
  expect(asked.ok(), 'ask for the code').toBeTruthy();
  const challenge = (await asked.json()) as { challengeId: string; devCode: string };
  const verified = await context.request.post(`${WEB}/v1/auth/otp/verify`, {
    data: { country: 'PT', number, challengeId: challenge.challengeId, code: challenge.devCode },
    headers,
  });
  expect(verified.ok(), 'check the code').toBeTruthy();
}

/** A tool to call the API as this person (to set up data for a test). */
export function apiAs(context: BrowserContext) {
  return async function call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const token = await accessToken(context);
    const res = await context.request.fetch(`${WEB}${path}`, {
      method,
      data: body === undefined ? undefined : (body as object),
      headers: { ...headers, Authorization: `Bearer ${token}` },
    });
    expect(res.ok(), `${method} ${path} -> ${res.status()} ${await res.text()}`).toBeTruthy();
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  };
}

/** A tool to upload a file as this person (to set up data for a test). Returns the safe address, for example /uploads/ab12.mp4. */
export function uploadAs(context: BrowserContext) {
  return async function upload(kind: 'image' | 'video' | 'audio', file: { name: string; mimeType: string; buffer: Buffer }): Promise<string> {
    const token = await accessToken(context);
    const res = await context.request.post(`${WEB}/v1/uploads`, { params: { kind }, multipart: { file }, headers: { ...headers, Authorization: `Bearer ${token}` } });
    expect(res.ok(), `upload ${kind} -> ${res.status()} ${await res.text()}`).toBeTruthy();
    return ((await res.json()) as { url: string }).url;
  };
}

export interface OpenOptions {
  lang?: Lang;
  screen?: Screen;
}

export const test = base.extend<{
  /** A new page in the signed-in window of this person (Rafi by default), on a phone-size screen and in the chosen language. */
  open: (who?: Who, options?: OpenOptions) => Promise<Page>;
  /** The signed-in window of this person, for tests that call the API. */
  windowOf: (who: Who) => Promise<BrowserContext>;
}>({
  windowOf: async ({ browser }, use) => {
    await use(async (who) => {
      let context = windows.get(who);
      if (!context) {
        context = await browser.newContext({ baseURL: WEB, deviceScaleFactor: 2, isMobile: true, hasTouch: true, viewport: PHONE });
        await signIn(context, who);
        windows.set(who, context);
      }
      return context;
    });
  },
  open: async ({ windowOf }, use, testInfo) => {
    const pages: Page[] = [];
    await use(async (who = 'rafi', { lang = 'en', screen = PHONE } = {}) => {
      const context = await windowOf(who);
      // The app takes the language from the account once the person is signed in.
      const token = await accessToken(context);
      const changed = await context.request.patch(`${WEB}/v1/me`, { data: { uiLang: lang }, headers: { ...headers, Authorization: `Bearer ${token}` } });
      expect(changed.ok(), 'set the language').toBeTruthy();
      const page = await context.newPage();
      await page.setViewportSize(screen);
      await page.addInitScript((l) => {
        try {
          localStorage.setItem('bm_has_session', '1');
          localStorage.setItem('bm_lang', l);
        } catch {
          /* the page may have no storage */
        }
      }, lang);
      pages.push(page);
      return page;
    });
    for (const page of pages) {
      if (testInfo.status !== testInfo.expectedStatus && !page.isClosed()) {
        await testInfo.attach(`screenshot-${pages.indexOf(page)}`, { body: await page.screenshot(), contentType: 'image/png' }).catch(() => undefined);
      }
      await page.close();
    }
  },
});

/** The page must not scroll sideways: that would mean something is wider than the screen. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(widths.scroll, 'page is wider than the screen').toBeLessThanOrEqual(widths.inner);
}
