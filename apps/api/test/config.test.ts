import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { describeMode, loadConfig } from '../src/config.js';
import { ConsoleSms } from '../src/providers/sms.js';

const twilio = {
  SMS_PROVIDER: 'twilio',
  TWILIO_ACCOUNT_SID: `AC${'a1'.repeat(16)}`,
  TWILIO_AUTH_TOKEN: 'secret-token-0123456789abcdef',
  TWILIO_FROM: '+351912345678',
};
const prod = { NODE_ENV: 'production', APP_SECRET: 'a-long-random-secret-with-more-than-32-characters', CORS_ORIGINS: 'https://app.example.com', ...twilio };

describe('production safety checks', () => {
  it('starts with good settings', () => {
    const c = loadConfig(prod);
    expect(c.isProd).toBe(true);
    expect(c.cookieSecure).toBe(true); // the login cookie only travels over https
    expect(c.devOtpEcho).toBe(false);
    expect(c.rateLimit).toBe(true);
  });

  it('refuses to start with dangerous settings', () => {
    expect(() => loadConfig({ ...prod, APP_SECRET: undefined })).toThrow(/APP_SECRET is required/);
    expect(() => loadConfig({ ...prod, APP_SECRET: 'short' })).toThrow(/at least 32/);
    expect(() => loadConfig({ ...prod, DEV_OTP_ECHO: 'true' })).toThrow(/DEV_OTP_ECHO/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: 'https://a.example,*' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...prod, RATE_LIMIT: 'false' })).toThrow(/RATE_LIMIT/); // would allow guessing login codes
    expect(() => loadConfig({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: 'http://app.example.com' })).toThrow(/https/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: 'https://a.example,http://b.example' })).toThrow(/b\.example/);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: 'http://localhost:5173' })).not.toThrow(); // this computer only
    expect(() => loadConfig({ ...prod, DATABASE_URL: 'mysql://x' }).databaseUrl).not.toThrow(); // checked when connecting
    expect(() => loadConfig({ ...prod, PORT: '99999' })).toThrow(/PORT/);
  });

  it('gives different keys for tokens, codes and phone numbers', () => {
    const c = loadConfig(prod);
    const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
    expect(new Set([hex(c.keys.jwt), hex(c.keys.otp), hex(c.keys.phone)]).size).toBe(3);
    const other = loadConfig({ ...prod, APP_SECRET: 'another-long-random-secret-with-over-32-characters' });
    expect(hex(other.keys.jwt)).not.toBe(hex(c.keys.jwt));
  });
});

/** Reads a .env file the simple way: KEY=VALUE lines, "#" lines and empty lines are skipped. */
function readEnvFile(path: URL): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

describe('first start on a new computer', () => {
  it('an empty APP_SECRET line counts as "not set"', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => loadConfig({ NODE_ENV: 'development', APP_SECRET: '' })).not.toThrow();
    expect(() => loadConfig({ NODE_ENV: 'development', APP_SECRET: '   ' })).not.toThrow();
    expect(warn).toHaveBeenCalled(); // it says that the insecure development secret is used
    warn.mockRestore();
    // ... but a real server never accepts it:
    expect(() => loadConfig({ ...prod, APP_SECRET: '' })).toThrow(/APP_SECRET is required/);
    expect(() => loadConfig({ ...prod, APP_SECRET: '   ' })).toThrow(/APP_SECRET is required/);
    expect(() => loadConfig({ ...prod, APP_SECRET: 'too short' })).toThrow(/at least 32/);
  });

  it('the copied .env.example starts in development, and the same file is refused in production', () => {
    const example = readEnvFile(new URL('../.env.example', import.meta.url));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dev = loadConfig(example);
    warn.mockRestore();
    expect(dev.isProd).toBe(false);
    expect(dev.isDev).toBe(true);
    expect(dev.devOtpEcho).toBe(true); // the 5-minute start shows the login code on the screen
    expect(dev.rateLimit).toBe(false); // development mode: testing is never stopped by "Too many requests"
    // Someone who only changes NODE_ENV and forgets the rest must be stopped.
    expect(() => loadConfig({ ...example, NODE_ENV: 'production' })).toThrow(/APP_SECRET is required/);
    expect(() => loadConfig({ ...example, NODE_ENV: 'production', APP_SECRET: prod.APP_SECRET })).toThrow(/DEV_OTP_ECHO/);
  });
});

describe('login codes in logs', () => {
  it('prints the code in development but never in production, and always hides most of the number', async () => {
    const lines: string[] = [];
    await new ConsoleSms(false, (l) => lines.push(l)).send('+351912345678', 'Your code is 123456');
    await new ConsoleSms(true, (l) => lines.push(l)).send('+351912345678', 'Your code is 654321');
    expect(lines[0]).toContain('123456');
    expect(lines[1]).not.toContain('654321');
    for (const l of lines) expect(l).not.toContain('912345678');
  });
});

describe('SMS settings', () => {
  it('production refuses the console SMS, because it sends nothing and nobody could log in', () => {
    expect(() => loadConfig({ ...prod, SMS_PROVIDER: 'console' })).toThrow(/SMS_PROVIDER=console/);
    expect(() => loadConfig({ ...prod, SMS_PROVIDER: undefined })).toThrow(/SMS_PROVIDER=console/); // console is the default
    expect(() => loadConfig({ NODE_ENV: 'development' })).not.toThrow(); // a computer at home still uses it
  });

  it('twilio needs real-looking settings, and a bad one stops the server with a clear message', () => {
    const c = loadConfig(prod);
    expect(c.smsProvider).toBe('twilio');
    expect(c.twilio).toEqual({ accountSid: twilio.TWILIO_ACCOUNT_SID, authToken: twilio.TWILIO_AUTH_TOKEN, from: '+351912345678' });
    expect(() => loadConfig({ ...prod, TWILIO_ACCOUNT_SID: undefined })).toThrow(/TWILIO_ACCOUNT_SID/);
    expect(() => loadConfig({ ...prod, TWILIO_ACCOUNT_SID: 'not-a-sid' })).toThrow(/TWILIO_ACCOUNT_SID/);
    expect(() => loadConfig({ ...prod, TWILIO_AUTH_TOKEN: 'short' })).toThrow(/TWILIO_AUTH_TOKEN/);
    expect(() => loadConfig({ ...prod, TWILIO_FROM: undefined })).toThrow(/TWILIO_FROM/);
    expect(() => loadConfig({ ...prod, TWILIO_FROM: '0912345678' })).toThrow(/TWILIO_FROM/);
    expect(() => loadConfig({ ...prod, TWILIO_FROM: 'ab' })).toThrow(/TWILIO_FROM/);
    expect(() => loadConfig({ ...prod, TWILIO_FROM: '12345' })).toThrow(/TWILIO_FROM/); // digits only is not a sender name
    expect(loadConfig({ ...prod, TWILIO_FROM: 'BanglarMokh' }).twilio?.from).toBe('BanglarMokh'); // a sender name
    const service = `MG${'b2'.repeat(16)}`;
    expect(loadConfig({ ...prod, TWILIO_FROM: undefined, TWILIO_MESSAGING_SERVICE_SID: service }).twilio?.messagingServiceSid).toBe(service);
    expect(() => loadConfig({ ...prod, TWILIO_FROM: undefined, TWILIO_MESSAGING_SERVICE_SID: 'nope' })).toThrow(/MESSAGING_SERVICE/);
  });

  it('has a daily limit of login codes for the whole app', () => {
    expect(loadConfig(prod).smsDailyLimit).toBe(500);
    expect(loadConfig({ ...prod, SMS_DAILY_LIMIT: '50' }).smsDailyLimit).toBe(50);
    expect(() => loadConfig({ ...prod, SMS_DAILY_LIMIT: '0' })).toThrow(/SMS_DAILY_LIMIT/);
    expect(() => loadConfig({ ...prod, SMS_DAILY_LIMIT: 'many' })).toThrow(/SMS_DAILY_LIMIT/);
  });
});

describe('the mode switch: development (the default) and production', () => {
  const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

  it('development is the default when nothing is set', () => {
    const warn = quiet();
    const c = loadConfig({});
    warn.mockRestore();
    expect(c.env).toBe('development');
    expect(c.isDev).toBe(true);
    expect(c.isProd).toBe(false);
  });

  it('development mode: the "Too many requests" limiter is OFF, even if an old .env file still says RATE_LIMIT=true', () => {
    const warn = quiet();
    expect(loadConfig({ NODE_ENV: 'development' }).rateLimit).toBe(false);
    expect(loadConfig({ NODE_ENV: 'development', RATE_LIMIT: 'true' }).rateLimit).toBe(false);
    expect(loadConfig({ NODE_ENV: 'development', RATE_LIMIT: 'false' }).rateLimit).toBe(false);
    warn.mockRestore();
  });

  it('development mode: DEV_RATE_LIMIT=true switches the limiter ON, to try how it feels', () => {
    const warn = quiet();
    expect(loadConfig({ NODE_ENV: 'development', DEV_RATE_LIMIT: 'true' }).rateLimit).toBe(true);
    warn.mockRestore();
  });

  it('production mode: the limiter is always ON and nothing can switch it off', () => {
    expect(loadConfig(prod).rateLimit).toBe(true);
    expect(() => loadConfig({ ...prod, RATE_LIMIT: 'false' })).toThrow(/RATE_LIMIT/);
    expect(loadConfig({ ...prod, DEV_RATE_LIMIT: 'false' }).rateLimit).toBe(true); // the development knob has no power here
  });

  it('the automatic tests (NODE_ENV=test) choose with RATE_LIMIT, and it is ON when they say nothing', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).rateLimit).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', RATE_LIMIT: 'false' }).rateLimit).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test' }).isDev).toBe(false);
  });

  it('waiting between login codes is relaxed only in development mode with the console sender (no SMS, no bill)', () => {
    const warn = quiet();
    const dev = loadConfig({ NODE_ENV: 'development' });
    expect(dev.otpResendCooldownSec).toBe(0);
    expect(dev.otpMaxPerHour).toBeGreaterThan(100);
    // A real sender costs money, so the waiting stays ON there, even in development mode.
    const devTwilio = loadConfig({ NODE_ENV: 'development', ...twilio });
    expect(devTwilio.otpResendCooldownSec).toBe(60);
    expect(devTwilio.otpMaxPerHour).toBe(5);
    warn.mockRestore();
    expect(loadConfig(prod).otpResendCooldownSec).toBe(60);
    expect(loadConfig(prod).otpMaxPerHour).toBe(5);
    expect(loadConfig({ NODE_ENV: 'test', APP_SECRET: prod.APP_SECRET }).otpResendCooldownSec).toBe(60);
  });

  it('a login lasts 10 days by default and can never be set to more than 10 days', () => {
    expect(loadConfig(prod).refreshTtlSec).toBe(10 * 86400);
    expect(loadConfig({ ...prod, REFRESH_TOKEN_TTL_DAYS: '3' }).refreshTtlSec).toBe(3 * 86400);
    expect(() => loadConfig({ ...prod, REFRESH_TOKEN_TTL_DAYS: '11' })).toThrow(/10 days at most/);
    expect(() => loadConfig({ ...prod, REFRESH_TOKEN_TTL_DAYS: '30' })).toThrow(/REFRESH_TOKEN_TTL_DAYS/); // the old default
    expect(() => loadConfig({ ...prod, REFRESH_TOKEN_TTL_DAYS: '0' })).toThrow(/REFRESH_TOKEN_TTL_DAYS/);
  });

  it('the .env.example starts in development mode and no longer sets RATE_LIMIT (the mode decides)', () => {
    const example = readEnvFile(new URL('../.env.example', import.meta.url));
    expect(example.NODE_ENV).toBe('development');
    expect(example.RATE_LIMIT).toBeUndefined();
  });

  it('the server says which mode it is in, and warns when development mode is open to the network', () => {
    const warn = quiet();
    const dev = describeMode(loadConfig({ NODE_ENV: 'development' }));
    expect(dev).toHaveLength(1);
    expect(dev[0]!.text).toMatch(/MODE: development/);
    expect(dev[0]!.text).toMatch(/Rate limit OFF/);
    expect(dev[0]!.text).toMatch(/at most 10 days/);
    const open = describeMode(loadConfig({ NODE_ENV: 'development', HOST: '0.0.0.0' }));
    expect(open.map((l) => l.level)).toEqual(['info', 'warn']);
    expect(open[1]!.text).toContain('0.0.0.0');
    expect(describeMode(loadConfig({ NODE_ENV: 'development', HOST: 'localhost' }))).toHaveLength(1);
    expect(describeMode(loadConfig({ NODE_ENV: 'development', DEV_RATE_LIMIT: 'true' }))[0]!.text).toMatch(/Rate limit ON/);
    warn.mockRestore();
    const production = describeMode(loadConfig({ ...prod, HOST: '0.0.0.0' }));
    expect(production).toHaveLength(1);
    expect(production[0]!.text).toMatch(/MODE: production/);
  });
});
