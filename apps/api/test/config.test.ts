import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { ConsoleSms } from '../src/providers/sms.js';

const prod = { NODE_ENV: 'production', APP_SECRET: 'a-long-random-secret-with-more-than-32-characters', CORS_ORIGINS: 'https://app.example.com' };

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
    expect(dev.devOtpEcho).toBe(true); // the 5-minute start shows the login code on the screen
    expect(dev.rateLimit).toBe(true);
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
