import { normalizeTag } from '@banglarmokh/contracts/tags';
import { hkdfSync } from 'node:crypto';
import { isAbsolute, relative, resolve } from 'node:path';
import { z } from 'zod';

const bool = (def: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(def)
    .transform((v) => v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** sqlite:./data/app.db | sqlite::memory: | postgres://user:pass@host:5432/db */
  DATABASE_URL: z.string().default('sqlite:./data/banglarmokh.db'),
  /** One master secret (32+ characters). Separate keys for tokens, OTP and phone hashes are derived from it. */
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters').optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY: bool('false'),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  UPLOAD_DIR: z.string().default('./data/uploads'),
  /** console = prints the code (development only). twilio = sends a real SMS (needed in production). */
  SMS_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  /** Twilio settings (SMS_PROVIDER=twilio). The sender is a phone number, a sender name, or a Messaging Service id. */
  TWILIO_ACCOUNT_SID: z.string().trim().optional(),
  TWILIO_AUTH_TOKEN: z.string().trim().optional(),
  TWILIO_FROM: z.string().trim().optional(),
  TWILIO_MESSAGING_SERVICE_SID: z.string().trim().optional(),
  /** The most login codes the whole app may send in 24 hours. Bots can start thousands of paid SMS; this caps the bill. */
  /** ffmpeg and ffprobe check and clean every uploaded video. Install ffmpeg, or give the full path here. */
  FFMPEG_PATH: z.string().trim().default('ffmpeg'),
  FFPROBE_PATH: z.string().trim().default('ffprobe'),
  SMS_DAILY_LIMIT: z.coerce.number().int().min(1).max(1_000_000).default(500),
  /** More words that can never be a tag (comma-separated, on top of the built-in list). */
  TAG_BLOCKLIST: z.string().default(''),
  /** Photos and videos that nobody attached to anything are removed after this many hours (0 = never). */
  UPLOAD_CLEANUP_HOURS: z.coerce.number().int().min(0).max(720).default(24),
  /**
   * Switches for the risky parts of the profile work. They stay OFF until the people and papers around them are ready
   * (a lawyer's review, trained checkers, a key kept apart from the database). See docs/SECURITY.md.
   */
  FEATURE_VERIFICATION: bool('false'),
  FEATURE_PRIVATE_DOCUMENTS: bool('false'),
  FEATURE_COMPANY_CHECKS: bool('false'),
  FEATURE_REFERENCES: bool('false'),
  /** The public address of the website. It is written in the SMS that asks a referee for a reference. Default: the first CORS_ORIGINS entry. */
  PUBLIC_WEB_URL: z.string().trim().url().optional(),
  /**
   * The key that locks every private paper (passport, ID photo, selfie). 32 random bytes, as 64 hex letters or as base64.
   * Keep it APART from the database and from the files: with only one of them, nothing can be read. Needed when any private part is ON.
   */
  PRIVATE_FILES_KEY: z.string().trim().optional(),
  /** Where the locked papers are saved. Never inside UPLOAD_DIR (that folder is served to everybody). */
  PRIVATE_DIR: z.string().default('./data/private'),
  DEV_OTP_ECHO: bool('false'),
  /**
   * The "Too many requests" limiter follows the MODE (NODE_ENV):
   *   production  = always ON (RATE_LIMIT=false is refused),
   *   development = OFF, so testing is never blocked. Set DEV_RATE_LIMIT=true to switch it ON and try how it feels,
   *   test        = the automatic tests choose with RATE_LIMIT (default ON), because they must check both.
   * In development mode an old "RATE_LIMIT=true" line in a .env file does nothing.
   */
  RATE_LIMIT: z.enum(['true', 'false']).optional(),
  DEV_RATE_LIMIT: bool('false'),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
  /** How long one login lasts, counted from the moment of login. Using the app does not make it longer. 10 days is the most that is allowed. */
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(10, 'A login can last 10 days at most').default(10),
  /** Reports from accounts younger than this do not count toward auto-hide (stops fake accounts from hiding real posts). */
  REPORT_MIN_ACCOUNT_AGE_HOURS: z.coerce.number().int().min(0).max(720).default(24),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

/** Which parts of the app are switched on. The web app asks for this once (GET /v1/features). */
export interface FeatureFlags {
  verification: boolean;
  privateDocuments: boolean;
  companyChecks: boolean;
  references: boolean;
}

export interface Config {
  /** The MODE switch (NODE_ENV). "development" is the default. "test" is only for the automatic tests. */
  env: 'development' | 'test' | 'production';
  isProd: boolean;
  /** true in development mode: made for testing on your own computer, with the safety limits relaxed. */
  isDev: boolean;
  host: string;
  port: number;
  databaseUrl: string;
  corsOrigins: string[];
  trustProxy: boolean;
  cookieSecure: boolean;
  uploadDir: string;
  smsProvider: 'console' | 'twilio';
  smsDailyLimit: number;
  /** Extra words that cannot be tags (standard form: no #, lower case). */
  tagBlocklist: string[];
  /** Unused uploads are removed after this many hours (0 = never). */
  uploadCleanupHours: number;
  features: FeatureFlags;
  /** The master key of the private store (null while every private part is OFF and no key was given). */
  privateKey: Buffer | null;
  privateDir: string;
  /** The address of the website, without a slash at the end. */
  publicWebUrl: string;
  ffmpegPath: string;
  ffprobePath: string;
  twilio: { accountSid: string; authToken: string; from?: string; messagingServiceSid?: string } | null;
  devOtpEcho: boolean;
  /** The "Too many requests" limiter. OFF in development mode, always ON in production. */
  rateLimit: boolean;
  /** Seconds a person must wait before asking for another login code (0 = no wait: development mode with the console sender). */
  otpResendCooldownSec: number;
  /** The most login codes one phone number may ask for in one hour. */
  otpMaxPerHour: number;
  accessTtlSec: number;
  /** The most a login can last, in seconds (at most 10 days). It is counted from the login, not from the last visit. */
  refreshTtlSec: number;
  reportMinAccountAgeSec: number;
  logLevel: string;
  keys: { jwt: Uint8Array; otp: Buffer; phone: Buffer; docNumber: Buffer };
}

const DEV_SECRET = 'dev-only-secret-never-use-in-production-0123456789abcdef';

/** Keys are separated with HKDF so a leak of one purpose cannot be reused for another. */
function derive(secret: string, label: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'banglarmokh/v1', label, 32));
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // A line like "APP_SECRET=" in a .env file gives an EMPTY text, not "missing". Count it as missing, so the copied
  // .env.example works on a computer and production still stops with "APP_SECRET is required".
  const parsed = envSchema.safeParse({ ...env, APP_SECRET: env.APP_SECRET?.trim() ? env.APP_SECRET : undefined });
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${lines}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === 'production';
  const isDev = e.NODE_ENV === 'development';
  const corsOrigins = e.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

  if (isProd) {
    if (!e.APP_SECRET) throw new Error('APP_SECRET is required in production');
    if (e.DEV_OTP_ECHO) throw new Error('DEV_OTP_ECHO must be false in production');
    if (corsOrigins.includes('*')) throw new Error('CORS_ORIGINS must list exact origins, not *');
    // The login cookie and the login codes must never travel over plain http (only this computer itself may use http).
    const plainHttp = corsOrigins.filter((o) => !o.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
    if (plainHttp.length > 0) throw new Error(`CORS_ORIGINS must use https:// in production (found ${plainHttp.join(', ')})`);
    // Switching these off would remove the protection against guessing login codes and against stolen cookies.
    if (e.RATE_LIMIT === 'false') throw new Error('RATE_LIMIT must be true in production');
    if (e.COOKIE_SECURE === 'false') throw new Error('COOKIE_SECURE must not be false in production');
  }

  // A real SMS company is needed to send codes. Without one nobody can log in on a live site, so stop with a clear message.
  if (isProd && e.SMS_PROVIDER === 'console') {
    throw new Error('SMS_PROVIDER=console cannot send login codes, so nobody could log in. Set SMS_PROVIDER=twilio and the TWILIO_* settings');
  }
  let twilio: Config['twilio'] = null;
  if (e.SMS_PROVIDER === 'twilio') {
    const sid = e.TWILIO_ACCOUNT_SID ?? '';
    const token = e.TWILIO_AUTH_TOKEN ?? '';
    const from = e.TWILIO_FROM || undefined;
    const service = e.TWILIO_MESSAGING_SERVICE_SID || undefined;
    if (!/^AC[0-9a-f]{32}$/i.test(sid)) throw new Error('TWILIO_ACCOUNT_SID is missing or is not an Account SID (it starts with AC)');
    if (token.length < 16) throw new Error('TWILIO_AUTH_TOKEN is missing or too short');
    if (!from && !service) throw new Error('Set TWILIO_FROM (a phone number or a sender name) or TWILIO_MESSAGING_SERVICE_SID');
    if (service && !/^MG[0-9a-f]{32}$/i.test(service)) throw new Error('TWILIO_MESSAGING_SERVICE_SID is not a Messaging Service SID (it starts with MG)');
    // A phone number (+351...) or a sender name of 3 to 11 letters and digits, with at least one letter.
    if (from && !/^\+[1-9]\d{6,14}$/.test(from) && !/^(?=.*[A-Za-z])[A-Za-z0-9 ]{3,11}$/.test(from)) {
      throw new Error('TWILIO_FROM must be a phone number like +351912345678, or a sender name of 3 to 11 letters and digits');
    }
    twilio = { accountSid: sid, authToken: token, ...(from ? { from } : {}), ...(service ? { messagingServiceSid: service } : {}) };
  }

  // The private store. A key that is given must be valid. A part that needs the store must have a key.
  let privateKey: Buffer | null = null;
  if (e.PRIVATE_FILES_KEY) {
    const raw = e.PRIVATE_FILES_KEY;
    const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('PRIVATE_FILES_KEY must be 32 random bytes (64 hex letters, or base64). Make one with: openssl rand -base64 32');
    privateKey = key;
  }
  const needsStore = e.FEATURE_PRIVATE_DOCUMENTS || e.FEATURE_VERIFICATION || e.FEATURE_COMPANY_CHECKS;
  if (needsStore && !privateKey) {
    throw new Error('PRIVATE_FILES_KEY is required when FEATURE_PRIVATE_DOCUMENTS, FEATURE_VERIFICATION or FEATURE_COMPANY_CHECKS is on');
  }
  if (privateKey && e.APP_SECRET && Buffer.from(e.APP_SECRET).equals(privateKey)) throw new Error('PRIVATE_FILES_KEY must not be the same as APP_SECRET');
  // The private folder must never be a place that is served to everybody.
  const rel = relative(resolve(e.UPLOAD_DIR), resolve(e.PRIVATE_DIR));
  const rel2 = relative(resolve(e.PRIVATE_DIR), resolve(e.UPLOAD_DIR));
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)) || (!rel2.startsWith('..') && !isAbsolute(rel2))) {
    throw new Error('PRIVATE_DIR must be a different folder from UPLOAD_DIR, and not inside it (UPLOAD_DIR is public)');
  }

  // The link in the reference SMS must open our website, over https on a live site.
  const publicWebUrl = (e.PUBLIC_WEB_URL ?? corsOrigins[0] ?? 'http://localhost:5173').replace(/\/+$/, '');
  if (isProd && e.FEATURE_REFERENCES && !publicWebUrl.startsWith('https://')) {
    throw new Error('PUBLIC_WEB_URL (or the first CORS_ORIGINS entry) must be an https:// address when FEATURE_REFERENCES is on');
  }

  const secret = e.APP_SECRET ?? DEV_SECRET;
  if (!e.APP_SECRET && e.NODE_ENV !== 'test') {
    console.warn('[config] APP_SECRET is not set. Using an insecure development secret.');
  }

  // THE MODE DECIDES (see the settings above): production is always strict, development is relaxed for testing.
  const rateLimit = isProd ? true : isDev ? e.DEV_RATE_LIMIT : e.RATE_LIMIT !== 'false';
  // Waiting between login codes and "5 codes an hour" protect the SMS bill. With the console sender (it prints the code, no
  // SMS, no cost) they only block a person who tests the login again and again, so development mode lets them go.
  // With a real sender (Twilio) they stay ON in every mode.
  const relaxedCodes = isDev && e.SMS_PROVIDER === 'console';

  return {
    env: e.NODE_ENV,
    isProd,
    isDev,
    host: e.HOST,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    corsOrigins,
    trustProxy: e.TRUST_PROXY,
    cookieSecure: e.COOKIE_SECURE ? e.COOKIE_SECURE === 'true' : isProd,
    uploadDir: e.UPLOAD_DIR,
    smsProvider: e.SMS_PROVIDER,
    smsDailyLimit: e.SMS_DAILY_LIMIT,
    tagBlocklist: e.TAG_BLOCKLIST.split(',').map((w) => normalizeTag(w)).filter(Boolean),
    uploadCleanupHours: e.UPLOAD_CLEANUP_HOURS,
    privateKey,
    privateDir: e.PRIVATE_DIR,
    publicWebUrl,
    features: {
      verification: e.FEATURE_VERIFICATION,
      privateDocuments: e.FEATURE_PRIVATE_DOCUMENTS,
      companyChecks: e.FEATURE_COMPANY_CHECKS,
      references: e.FEATURE_REFERENCES,
    },
    ffmpegPath: e.FFMPEG_PATH,
    ffprobePath: e.FFPROBE_PATH,
    twilio,
    devOtpEcho: e.DEV_OTP_ECHO,
    rateLimit,
    otpResendCooldownSec: relaxedCodes ? 0 : 60,
    otpMaxPerHour: relaxedCodes ? 1000 : 5,
    accessTtlSec: e.ACCESS_TOKEN_TTL_SEC,
    refreshTtlSec: e.REFRESH_TOKEN_TTL_DAYS * 86400,
    reportMinAccountAgeSec: e.REPORT_MIN_ACCOUNT_AGE_HOURS * 3600,
    logLevel: e.LOG_LEVEL,
    keys: { jwt: derive(secret, 'jwt'), otp: derive(secret, 'otp'), phone: derive(secret, 'phone'), docNumber: derive(secret, 'docnum') },
  };
}

export interface ModeLine {
  level: 'info' | 'warn';
  text: string;
}

const LOOPBACK = /^(localhost|::1|127(\.\d{1,3}){3})$/;

/**
 * What the person who starts the server should read: which mode it runs in, and what that mode changes.
 * server.ts prints these lines first, so nobody has to guess why a limit is (not) there.
 */
export function describeMode(c: Config): ModeLine[] {
  if (c.isProd) {
    return [{ level: 'info', text: 'MODE: production. Rate limit ON. Secure cookies. Real SMS. Every safety check is ON.' }];
  }
  if (!c.isDev) return [{ level: 'info', text: `MODE: ${c.env}.` }];
  const days = Math.round(c.refreshTtlSec / 86400);
  const lines: ModeLine[] = [
    {
      level: 'info',
      text:
        `MODE: development (the default, made for testing on your computer). ` +
        `Rate limit ${c.rateLimit ? 'ON (DEV_RATE_LIMIT=true)' : 'OFF'}. ` +
        `Login codes: ${c.otpResendCooldownSec === 0 ? 'no waiting between codes' : 'waiting between codes is ON'}. ` +
        `A login lasts at most ${days} days. For the real website set NODE_ENV=production.`,
    },
  ];
  if (!LOOPBACK.test(c.host)) {
    lines.push({
      level: 'warn',
      text: `The server listens on ${c.host}, so other computers can reach it while the safety limits are relaxed. Use HOST=127.0.0.1 on your own computer. For a real website set NODE_ENV=production.`,
    });
  }
  return lines;
}
