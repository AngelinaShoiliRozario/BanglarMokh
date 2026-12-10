import { createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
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
  let asked = await context.request.post(`${WEB}/v1/auth/otp/request`, { data: { country: 'PT', number }, headers });
  // When a test fails, Playwright starts a new worker and every person has to log in again. The server lets one number ask for a code
  // only once a minute, so wait for that (and give the test that much more time) instead of failing every test that follows.
  for (let round = 0; asked.status() === 429 && round < 2; round += 1) {
    const body = (await asked.json().catch(() => ({}))) as { error?: { details?: { retryAfterSec?: number } } };
    const seconds = body.error?.details?.retryAfterSec ?? 60;
    if (seconds > 120) break; // "5 codes an hour" is not a short wait: let the test fail with the real reason
    const info = base.info();
    info.setTimeout(info.timeout + (seconds + 2) * 1000);
    await new Promise((done) => setTimeout(done, (seconds + 1) * 1000));
    asked = await context.request.post(`${WEB}/v1/auth/otp/request`, { data: { country: 'PT', number }, headers });
  }
  expect(asked.ok(), `ask for the code (${asked.status()})`).toBeTruthy();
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

/* ---------- test pictures ---------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A plain-colour PNG picture made right here, so a test needs no picture files. */
export function pngFile(name: string, width: number, height: number, [r, g, b]: [number, number, number]): { name: string; mimeType: string; buffer: Buffer } {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits for each colour
  header[9] = 2; // red, green, blue
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = r;
    row[2 + x * 3] = g;
    row[3 + x * 3] = b;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const buffer = Buffer.concat([signature, pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
  return { name, mimeType: 'image/png', buffer };
}

/* ---------- the checks and papers work (needs the server started with E2E_FEATURES=on) ---------- */

/** True when the test server has every part of the checks and papers work switched on (npm run test:e2e:features). */
export const FEATURES_ON = process.env.E2E_FEATURES === 'on';

const DATA_DIR = resolve(process.cwd(), '.e2e-data');

interface StaffAccount {
  username: string;
  password: string;
  key: string;
  role: 'checker' | 'admin';
}

export function staffAccount(username: 'e2echecker' | 'e2eadmin'): StaffAccount {
  const all = JSON.parse(readFileSync(`${DATA_DIR}/staff.json`, 'utf8')) as Record<string, StaffAccount>;
  const found = all[username];
  if (!found) throw new Error(`No team account ${username}. Start the tests with E2E_FEATURES=on.`);
  return found;
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of text.replace(/\s+/g, '').toUpperCase()) {
    value = (value << 5) | BASE32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** The 6-digit code of an authenticator app for one 30-second step (RFC 6238). */
function totpAt(key: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(key)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 15;
  const binary = ((hmac[offset]! & 0x7f) << 24) | (hmac[offset + 1]! << 16) | (hmac[offset + 2]! << 8) | hmac[offset + 3]!;
  return String(binary % 1_000_000).padStart(6, '0');
}

/**
 * A fresh code for a team account. The server accepts every code only ONCE (a code that was seen cannot be used again),
 * so the last step that was handed out is kept in a file, and a new login waits for the next step when needed.
 */
export async function staffCode(username: 'e2echecker' | 'e2eadmin'): Promise<string> {
  const account = staffAccount(username);
  const file = `${DATA_DIR}/staff-steps.json`;
  const steps = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>) : {};
  const now = Math.floor(Date.now() / 30_000);
  const step = Math.max((steps[username] ?? 0) + 1, now - 1);
  steps[username] = step;
  writeFileSync(file, JSON.stringify(steps));
  // The server accepts the step before, this one and the next one: wait until this step is no more than one ahead.
  const wait = (step - 1) * 30_000 - Date.now() + 300;
  if (wait > 0) await new Promise((done) => setTimeout(done, wait));
  return totpAt(account.key, step);
}

/** Log in as a member of the team through the API (to set up or to check something). Returns a tool to call the team's API. */
export async function staffApiAs(context: BrowserContext, username: 'e2echecker' | 'e2eadmin') {
  const account = staffAccount(username);
  const res = await context.request.post(`${WEB}/v1/staff/login`, { data: { username, password: account.password, code: await staffCode(username) }, headers });
  expect(res.ok(), `team login -> ${res.status()} ${await res.text()}`).toBeTruthy();
  const { token } = (await res.json()) as { token: string };
  return async function call<T = unknown>(method: 'GET' | 'POST', path: string, body?: unknown, expected = 200): Promise<T> {
    const answer = await context.request.fetch(`${WEB}/v1/staff${path}`, { method, data: body === undefined ? undefined : (body as object), headers: { ...headers, Authorization: `Bearer ${token}` } });
    expect(answer.status(), `${method} /staff${path} -> ${answer.status()} ${await answer.text()}`).toBe(expected);
    const text = await answer.text();
    return (text ? JSON.parse(text) : undefined) as T;
  };
}

/** Put a photo in the locked store as this person (to set up data for a test). Returns the id of the photo. */
export function privatePhotoAs(context: BrowserContext) {
  return async function put(purpose: 'vault' | 'check', file: { name: string; mimeType: string; buffer: Buffer }): Promise<string> {
    const token = await accessToken(context);
    const res = await context.request.post(`${WEB}/v1/private-files`, { params: { purpose }, multipart: { file }, headers: { ...headers, Authorization: `Bearer ${token}` } });
    expect(res.ok(), `private upload -> ${res.status()} ${await res.text()}`).toBeTruthy();
    return ((await res.json()) as { id: string }).id;
  };
}

/** The newest reference link that a (test) text message carried: the server writes the message in its log file. */
export function lastReferenceToken(): string {
  const log = readFileSync(`${DATA_DIR}/api.log`, 'utf8');
  const all = [...log.matchAll(/\/r\/([A-Za-z0-9_-]{20,})/g)];
  const last = all[all.length - 1]?.[1];
  if (!last) throw new Error('No reference link in the server log');
  return last;
}

/** A valid-looking Portuguese tax number (it passes the check digit) that is different on every call. */
export function taxNumber(seed = 0): string {
  for (let n = 500_000_000 + ((Date.now() + seed * 7919) % 400_000_000); ; n += 1) {
    const digits = String(n).split('').map(Number);
    const sum = digits.slice(0, 8).reduce((acc, d, i) => acc + d * (9 - i), 0);
    const check = 11 - (sum % 11) >= 10 ? 0 : 11 - (sum % 11);
    if (check === digits[8]) return String(n);
  }
}
