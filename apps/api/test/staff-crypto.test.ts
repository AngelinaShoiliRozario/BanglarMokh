import { describe, expect, it } from 'vitest';
import { decoyHash, hashPassword, passwordProblem, verifyPassword } from '../src/lib/password.js';
import { base32Decode, base32Encode, newTotpSecret, otpauthUri, stepOf, totpAt, verifyTotp } from '../src/lib/totp.js';

/** The secret of the official RFC 6238 test list: the text "12345678901234567890". */
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('the 6-digit code of an authenticator app (RFC 6238)', () => {
  it('gives the same codes as the official test list', () => {
    // The list shows 8 digits; the last 6 are what an authenticator app shows.
    const list: Array<[number, string]> = [[59, '287082'], [1_111_111_109, '081804'], [1_111_111_111, '050471'], [1_234_567_890, '005924'], [2_000_000_000, '279037'], [20_000_000_000, '353130']];
    for (const [seconds, code] of list) expect(totpAt(RFC_SECRET, stepOf(seconds * 1000))).toBe(code);
  });

  it('writes and reads base32 the way the apps do', () => {
    expect(base32Decode(RFC_SECRET).toString('utf8')).toBe('12345678901234567890');
    expect(base32Encode(Buffer.from('12345678901234567890'))).toBe(RFC_SECRET);
    expect(base32Decode(RFC_SECRET.toLowerCase().replace(/(.{4})/g, '$1 '))).toEqual(base32Decode(RFC_SECRET)); // spaces and small letters are fine
    expect(() => base32Decode('not base32 !')).toThrow();
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/); // 160 bits
    expect(newTotpSecret()).not.toBe(secret);
  });

  it('accepts the step before and after (phone clocks are a little off) and tells which step matched', () => {
    const now = 1_700_000_000_000;
    const step = stepOf(now);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step), now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + 2), now)).toBeNull();
  });

  it('refuses anything that is not exactly 6 digits', () => {
    const now = 1_700_000_000_000;
    const good = totpAt(RFC_SECRET, stepOf(now));
    for (const bad of ['', '12345', `${good}0`, ` ${good}`, `${good} `, 'abcdef', '１２３４５６']) expect(verifyTotp(RFC_SECRET, bad, now)).toBeNull();
  });

  it('makes the address that a QR code holds, with the name of the app and the person', () => {
    const uri = otpauthUri('rima.checker', RFC_SECRET, 'BanglarMokh Team');
    expect(uri.startsWith('otpauth://totp/BanglarMokh%20Team%3Arima.checker?')).toBe(true);
    expect(uri).toContain(`secret=${RFC_SECRET}`);
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });
});

describe('the password of a team member', () => {
  it('is saved only as a slow salted hash that can be checked but not read', async () => {
    const password = 'correct horse battery staple';
    const hash = await hashPassword(password);
    expect(hash).toMatch(/^scrypt\$32768\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(hash).not.toContain('correct');
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword('correct horse battery stapl', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
    expect(await hashPassword(password)).not.toBe(hash); // a new salt every time
  });

  it('treats a letter written in two ways as the same password', async () => {
    const composed = 'café café café';
    const decomposed = 'café café café';
    expect(await verifyPassword(decomposed, await hashPassword(composed))).toBe(true);
  });

  it('says "no" to a damaged or dangerous stored value instead of failing', async () => {
    for (const bad of ['', 'plain', 'scrypt$1$2', 'bcrypt$32768$8$1$c2FsdHNhbHQ$aGFzaA', 'scrypt$32768$8$1$c2FsdA$aGFzaA', 'scrypt$999999999$8$1$c2FsdHNhbHRzYWx0$aGFzaA', 'scrypt$0$8$1$c2FsdHNhbHRzYWx0$aGFzaA', 'scrypt$32768$8$1$$']) {
      expect(await verifyPassword('anything at all', bad)).toBe(false);
    }
  });

  it('has a decoy hash, so a wrong name takes as long as a wrong password', async () => {
    const decoy = await decoyHash();
    expect(decoy).toMatch(/^scrypt\$/);
    expect(await decoyHash()).toBe(decoy);
    expect(await verifyPassword('anything at all', decoy)).toBe(false);
  });

  it('asks for a long password (at least 12 characters) that is not one repeated sign', () => {
    expect(passwordProblem('short one')).toMatch(/12/);
    expect(passwordProblem('aaaaaaaaaaaaaaaa')).toMatch(/simple/);
    expect(passwordProblem('abababababababab')).toMatch(/simple/);
    expect(passwordProblem('x'.repeat(201))).toMatch(/long/);
    expect(passwordProblem('blue river walks slowly')).toBeNull();
  });
});
