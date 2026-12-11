import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, RouteOptions } from 'fastify';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/index.js';
import type { SmsProvider } from '../src/providers/sms.js';
import { LocalDiskStorage } from '../src/providers/storage.js';
import { LocalDiskVault } from '../src/providers/vault.js';
import type { Deps } from '../src/types.js';

/**
 * Set TEST_DATABASE_URL=postgres://... to run the SAME tests against PostgreSQL.
 * Without it, tests use an in-memory SQLite database (fast, nothing to install).
 */
export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'sqlite::memory:';
export const isPostgres = TEST_DB.startsWith('postgres');

/** A fixed key for tests only (32 bytes as hex). Real servers make their own with: openssl rand -base64 32 */
export const TEST_PRIVATE_KEY = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

class FakeSms implements SmsProvider {
  sent: Array<{ to: string; message: string }> = [];
  async send(to: string, message: string): Promise<void> {
    this.sent.push({ to, message });
  }
}

export interface TestApp {
  app: FastifyInstance;
  deps: Deps;
  sms: FakeSms;
  routes: Array<{ method: string; url: string }>;
  close(): Promise<void>;
}

/** Each test app gets its own empty PostgreSQL schema, so apps never touch each other's data. */
async function pgAdmin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DB });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  let databaseUrl = TEST_DB;
  let schema: string | null = null;
  if (isPostgres) {
    schema = `bm_${Math.random().toString(16).slice(2, 12)}`;
    await pgAdmin(`CREATE SCHEMA ${schema}`);
    databaseUrl = `${TEST_DB}${TEST_DB.includes('?') ? '&' : '?'}options=-c%20search_path%3D${schema}`;
  }
  const uploadDir = mkdtempSync(join(tmpdir(), 'bm-uploads-'));
  const privateDir = mkdtempSync(join(tmpdir(), 'bm-private-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    APP_SECRET: 'test-secret-test-secret-test-secret-1234',
    CORS_ORIGINS: 'http://localhost:5173',
    UPLOAD_DIR: uploadDir,
    PRIVATE_DIR: privateDir,
    PRIVATE_FILES_KEY: TEST_PRIVATE_KEY,
    DEV_OTP_ECHO: 'true',
    RATE_LIMIT: 'false',
    REPORT_MIN_ACCOUNT_AGE_HOURS: '0',
    ...env,
  });
  const sms = new FakeSms();
  const deps: Deps = {
    config,
    db: createDatabase(config.databaseUrl),
    sms,
    storage: new LocalDiskStorage(uploadDir),
    vault: new LocalDiskVault(privateDir, config.privateKey!),
  };
  await deps.db.migrate();
  const routes: TestApp['routes'] = [];
  const app = await buildApp(deps, {
    onRoute: (r: RouteOptions) => {
      for (const m of [r.method].flat()) routes.push({ method: String(m), url: r.url });
    },
  });
  await app.ready();
  return {
    app,
    deps,
    sms,
    routes,
    close: async () => {
      await app.close();
      await deps.db.close();
      if (schema) await pgAdmin(`DROP SCHEMA ${schema} CASCADE`);
      rmSync(uploadDir, { recursive: true, force: true });
      rmSync(privateDir, { recursive: true, force: true });
    },
  };
}

/* ---------- people ---------- */

let counter = 0;
/** A fresh, valid Portuguese mobile number every time. */
export function nextPtNumber(): string {
  counter += 1;
  return `91${String(1_000_000 + counter * 7).slice(-7)}`;
}
export function nextBdNumber(): string {
  counter += 1;
  return `017${String(10_000_000 + counter * 13).slice(-8)}`;
}

export interface Person {
  id: string;
  name: string;
  token: string;
  refreshCookie: string;
  country: 'PT' | 'BD';
  number: string;
  /** Call the API as this person. */
  call: (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: unknown) => Promise<{ status: number; json: any; headers: Record<string, any> }>;
}

export function caller(app: FastifyInstance, token: string | null) {
  return async (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: unknown) => {
    const res = await app.inject({
      method,
      url,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(body !== undefined ? { payload: JSON.stringify(body) } : {}),
    });
    let json: any = null;
    try {
      json = res.body ? JSON.parse(res.body) : null;
    } catch {
      json = res.body;
    }
    return { status: res.statusCode, json, headers: res.headers as Record<string, any> };
  };
}

/** Sign up (or log in) through the real OTP flow. */
export async function signUp(
  t: TestApp,
  opts: { name?: string; city?: string; district?: string | null; country?: 'PT' | 'BD'; number?: string } = {},
): Promise<Person> {
  const country = opts.country ?? 'PT';
  const number = opts.number ?? (country === 'PT' ? nextPtNumber() : nextBdNumber());
  const req = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { country, number } });
  if (req.statusCode !== 200) throw new Error(`otp request failed: ${req.statusCode} ${req.body}`);
  const { challengeId, devCode } = req.json();
  const ver = await t.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { country, number, challengeId, code: devCode } });
  if (ver.statusCode !== 200) throw new Error(`otp verify failed: ${ver.statusCode} ${ver.body}`);
  const body = ver.json();
  const cookie = ver.cookies.find((c) => c.name === 'bm_rt')?.value ?? '';
  const call = caller(t.app, body.accessToken);
  const name = opts.name ?? `Person ${counter}`;
  if (opts.name !== null) {
    const patch = await call('PATCH', '/v1/me', { name, city: opts.city ?? 'Lisbon', ...(opts.district === undefined ? { district: 'Sylhet' } : { district: opts.district }) });
    if (patch.status !== 200) throw new Error(`profile setup failed: ${patch.status} ${JSON.stringify(patch.json)}`);
  }
  return { id: body.user.id, name, token: body.accessToken, refreshCookie: cookie, country, number, call };
}

/** Make two people friends through the real request + accept flow. */
export async function befriend(a: Person, b: Person): Promise<void> {
  const sent = await a.call('POST', '/v1/friends/requests', { userId: b.id });
  if (sent.status !== 200) throw new Error(`friend request failed: ${sent.status} ${JSON.stringify(sent.json)}`);
  if (sent.json.status === 'friends') return;
  const accepted = await b.call('POST', `/v1/friends/requests/${sent.json.requestId}/accept`);
  if (accepted.status !== 200) throw new Error(`accept failed: ${accepted.status} ${JSON.stringify(accepted.json)}`);
}

export const unique = () => Math.random().toString(36).slice(2, 8);

/* ---------- files ---------- */

import sharp from 'sharp';

export async function makePng(width = 64, height = 48): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#0a5c45' } }).png().toBuffer();
}

/** Upload a file through the real multipart route. */
export async function upload(
  t: TestApp,
  person: Pick<Person, 'token'> | null,
  kind: 'image' | 'video' | 'audio',
  data: Buffer,
  opts: { filename?: string; mime?: string } = {},
) {
  const boundary = `----bm${Math.random().toString(16).slice(2)}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${opts.filename ?? 'file.bin'}"\r\nContent-Type: ${opts.mime ?? 'application/octet-stream'}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const res = await t.app.inject({
    method: 'POST',
    url: `/v1/uploads?kind=${kind}`,
    payload: Buffer.concat([head, data, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, ...(person ? { authorization: `Bearer ${person.token}` } : {}) },
  });
  let json: any = null;
  try {
    json = JSON.parse(res.body);
  } catch {
    json = res.body;
  }
  return { status: res.statusCode, json, headers: res.headers as Record<string, any> };
}

export async function uploadImage(t: TestApp, person: Pick<Person, 'token'>): Promise<string> {
  const res = await upload(t, person, 'image', await makePng(), { filename: 'a.png', mime: 'image/png' });
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.url as string;
}

/* ---------- real test videos (made with ffmpeg) ---------- */

const hasTool = (name: string) => spawnSync(name, ['-version'], { stdio: 'ignore' }).status === 0;
/** Tests of video uploads need ffmpeg and ffprobe, the same tools the server uses. Without them those tests are skipped. */
export const hasFfmpeg = hasTool('ffmpeg') && hasTool('ffprobe');
export const hasVpx = hasFfmpeg && /libvpx/.test(spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout);

export interface TestVideo {
  width?: number;
  height?: number;
  seconds?: number;
  format?: 'mp4' | 'webm';
  /** Hidden data to put inside, such as a GPS place. */
  metadata?: Record<string, string>;
  /** The turn (degrees) a phone writes into a video it filmed upright, with the picture stored sideways. */
  rotate?: 90 | 180 | 270;
  sound?: boolean;
}

/** A tiny real video. */
export function makeVideo(o: TestVideo = {}): Buffer {
  const { width = 64, height = 48, seconds = 1, format = 'mp4', metadata = {}, rotate, sound = true } = o;
  const dir = mkdtempSync(join(tmpdir(), 'bm-testvideo-'));
  try {
    const first = join(dir, `first.${format}`);
    const meta = Object.entries(metadata).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
    const args = [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', `testsrc=size=${width}x${height}:rate=${seconds > 100 ? 1 : 10}:duration=${seconds}`,
      ...(sound ? ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`] : []),
      '-c:v', format === 'webm' ? 'libvpx' : 'mpeg4',
      ...(sound ? ['-c:a', format === 'webm' ? 'libvorbis' : 'aac'] : []),
      ...meta,
      first,
    ];
    const made = spawnSync('ffmpeg', args, { encoding: 'utf8' });
    if (made.status !== 0) throw new Error(`could not make a test video: ${made.stderr}`);
    let result = first;
    if (rotate) {
      result = join(dir, `turned.${format}`);
      const turned = spawnSync('ffmpeg', ['-v', 'error', '-y', '-display_rotation', String(rotate), '-i', first, '-c', 'copy', result], { encoding: 'utf8' });
      if (turned.status !== 0) throw new Error(`could not turn a test video: ${turned.stderr}`);
    }
    return readFileSync(result);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** What ffprobe says about a stored file. */
export function probe(file: string): { streams: Array<Record<string, any>>; format: Record<string, any> } {
  const out = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file], { encoding: 'utf8' });
  return JSON.parse(out.stdout);
}

/* ---------- private papers ---------- */

/** Upload a photo of a paper through the real private route. */
export async function privateUpload(
  t: TestApp,
  person: Pick<Person, 'token'> | null,
  purpose: 'vault' | 'check',
  data: Buffer,
  opts: { filename?: string; mime?: string } = {},
) {
  const boundary = `----bm${Math.random().toString(16).slice(2)}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${opts.filename ?? 'paper.png'}"\r\nContent-Type: ${opts.mime ?? 'image/png'}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const res = await t.app.inject({
    method: 'POST',
    url: `/v1/private-files?purpose=${purpose}`,
    payload: Buffer.concat([head, data, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, ...(person ? { authorization: `Bearer ${person.token}` } : {}) },
  });
  let json: any = null;
  try {
    json = JSON.parse(res.body);
  } catch {
    json = res.body;
  }
  return { status: res.statusCode, json, headers: res.headers as Record<string, any> };
}

/** A picture that looks like a paper (not a flat colour, so a mark on it can be measured). */
export async function makePaperPhoto(width = 320, height = 200): Promise<Buffer> {
  const stripes = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = (y * width + x) * 3;
    const v = ((x >> 3) + (y >> 3)) % 2 === 0 ? 230 : 190;
    stripes[i] = v; stripes[i + 1] = v - 10; stripes[i + 2] = v - 40;
  }
  return sharp(stripes, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

/* ---------- staff: the people who check papers ---------- */

export const STAFF_PASSWORD = 'a long phrase for the tests only';
// Hashing a password is slow on purpose, so it is done once and shared by every test account.
let sharedPasswordHash: Promise<string> | null = null;

export interface StaffAccount {
  id: string;
  username: string;
  password: string;
  secret: string;
  role: 'checker' | 'admin';
}

/** Make a staff account the way the server tool does. */
export async function makeStaff(t: TestApp, role: 'checker' | 'admin' = 'checker', username = `staff${unique()}`): Promise<StaffAccount> {
  const { hashPassword } = await import('../src/lib/password.js');
  const { newTotpSecret } = await import('../src/lib/totp.js');
  const { newId } = await import('../src/lib/ids.js');
  sharedPasswordHash ??= hashPassword(STAFF_PASSWORD);
  const id = newId();
  const secret = newTotpSecret();
  await t.deps.db.staff.users.insert({
    id, username, passwordHash: await sharedPasswordHash, totpSealed: t.deps.vault.sealText('totp', secret, `staff:${id}`), lastTotpStep: null,
    role, failedLogins: 0, lockedUntil: null, disabledAt: null, lastLoginAt: null, createdAt: new Date().toISOString(),
  });
  return { id, username, password: STAFF_PASSWORD, secret, role };
}

/** The 6-digit code of the authenticator app for the 30-second step that is `offset` steps from now. */
export async function staffCode(account: StaffAccount, offset = 0): Promise<string> {
  const { stepOf, totpAt } = await import('../src/lib/totp.js');
  return totpAt(account.secret, stepOf(Date.now()) + offset);
}

export async function staffLogin(t: TestApp, account: StaffAccount, over: { password?: string; code?: string; username?: string } = {}) {
  const code = over.code ?? (await staffCode(account));
  return caller(t.app, null)('POST', '/v1/staff/login', { username: over.username ?? account.username, password: over.password ?? account.password, code });
}

/** A logged-in staff member: `call` works like Person.call, but with the staff token. */
export async function staffSession(t: TestApp, role: 'checker' | 'admin' = 'checker') {
  const account = await makeStaff(t, role);
  const login = await staffLogin(t, account);
  if (login.status !== 200) throw new Error(`staff login failed: ${login.status} ${JSON.stringify(login.json)}`);
  const token = login.json.token as string;
  return { account, token, call: caller(t.app, token) };
}
