import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuthService } from '../src/modules/auth/service.js';
import { SmsError, TwilioSms } from '../src/providers/sms.js';
import { createTestApp, nextPtNumber, type TestApp } from './helpers.js';

const options = { accountSid: `AC${'a1'.repeat(16)}`, authToken: 'secret-token-0123456789abcdef', from: '+351912345678' };

function fakeFetch(answer: (init: RequestInit) => Promise<Response> | Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return answer(init!);
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const created = () => new Response(JSON.stringify({ sid: 'SM123' }), { status: 201 });

describe('TwilioSms', () => {
  it('sends the message with the right address, password and form fields', async () => {
    const { impl, calls } = fakeFetch(created);
    await new TwilioSms(options, impl).send('+351912000001', 'Your Banglarmokh code is 123456.');
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${options.accountSid}/Messages.json`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from(`${options.accountSid}:${options.authToken}`).toString('base64')}`);
    const form = init.body as URLSearchParams;
    expect(form.get('To')).toBe('+351912000001');
    expect(form.get('From')).toBe('+351912345678');
    expect(form.get('Body')).toBe('Your Banglarmokh code is 123456.');
    expect(init.redirect).toBe('error'); // a redirect could carry the password to another website
  });

  it('uses a Messaging Service instead of a sender when one is set, and also serves Bangladesh', async () => {
    const { impl, calls } = fakeFetch(created);
    const service = `MG${'b2'.repeat(16)}`;
    await new TwilioSms({ accountSid: options.accountSid, authToken: options.authToken, messagingServiceSid: service }, impl).send('+8801712345678', 'code');
    const form = calls[0]!.init.body as URLSearchParams;
    expect(form.get('MessagingServiceSid')).toBe(service);
    expect(form.has('From')).toBe(false);
  });

  it('refuses a country we do not serve, without calling the SMS company', async () => {
    const { impl, calls } = fakeFetch(created);
    await expect(new TwilioSms(options, impl).send('+14155550100', 'code')).rejects.toMatchObject({ name: 'SmsError', reason: 'country' });
    expect(calls).toHaveLength(0);
  });

  it('turns a refusal into an error that never holds the number, the code or the company text', async () => {
    const { impl } = fakeFetch(() => new Response(JSON.stringify({ code: 21211, message: "Invalid 'To' Phone Number: +351912000001" }), { status: 400 }));
    const error = await new TwilioSms(options, impl).send('+351912000001', 'Your code is 654321').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SmsError);
    expect(error).toMatchObject({ reason: 'provider', status: 400, providerCode: 21211 });
    expect(JSON.stringify([(error as Error).message, (error as Error).stack?.split('\n')[0]])).not.toMatch(/912000001|654321|Invalid/);
  });

  it('reports a network failure and a slow answer', async () => {
    const down = fakeFetch(() => {
      throw new TypeError('fetch failed: getaddrinfo ENOTFOUND api.twilio.com');
    });
    await expect(new TwilioSms(options, down.impl).send('+351912000001', 'x')).rejects.toMatchObject({ reason: 'network' });
    const slow = fakeFetch((init) => new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))));
    await expect(new TwilioSms(options, slow.impl, 20).send('+351912000001', 'x')).rejects.toMatchObject({ reason: 'timeout' });
  });
});

describe('login codes: the daily limit and a failing SMS company', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ SMS_DAILY_LIMIT: '5' });
  });
  afterAll(async () => {
    await t.close();
  });

  const ask = (number: string) =>
    t.app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: JSON.stringify({ country: 'PT', number }), headers: { 'content-type': 'application/json' } });

  it('tells nobody a code that was never sent, and lets the person try again at once', async () => {
    const number = nextPtNumber();
    const spy = vi.spyOn(t.sms, 'send').mockRejectedValueOnce(new SmsError('provider', 'The SMS company refused the message (HTTP 400)', 400, 21211));
    const failed = await ask(number);
    expect(failed.statusCode).toBe(503);
    expect(failed.json().error.code).toBe('sms_failed');
    expect(JSON.stringify(failed.json())).not.toMatch(/devCode|challengeId/);
    spy.mockRestore();
    // The failed code was removed, so the 60-second wait does not apply.
    const again = await ask(number);
    expect(again.statusCode).toBe(200);
    expect(again.json().devCode).toMatch(/^\d{6}$/);
  });

  it('warns at 80% and again at 100% of the daily limit, then stops sending, and the log never holds a number or a code', async () => {
    const logs: Array<{ level: string; obj: object; msg: string }> = [];
    const svc = createAuthService(t.deps, {
      warn: (obj, msg) => logs.push({ level: 'warn', obj, msg }),
      error: (obj, msg) => logs.push({ level: 'error', obj, msg }),
    });
    // One code was already made by the test above (the failed one was removed, the second one counts), so four more fill the day.
    const numbers = [nextPtNumber(), nextPtNumber(), nextPtNumber(), nextPtNumber()];
    const results: string[] = [];
    for (const number of numbers) {
      const out = await svc.requestOtp({ country: 'PT', number }).catch((e: { code?: string }) => e.code ?? 'error');
      results.push(typeof out === 'string' ? out : 'sent');
    }
    expect(results).toEqual(['sent', 'sent', 'sent', 'sent']);
    expect(logs.map((l) => l.level)).toEqual(['warn', 'error']);
    expect(logs[0]!.msg).toMatch(/80%/);
    expect(logs[1]!.msg).toMatch(/now reached/);

    const sentBefore = t.sms.sent.length;
    const over = await ask(nextPtNumber());
    expect(over.statusCode).toBe(503);
    expect(over.json().error.code).toBe('sms_limit');
    expect(t.sms.sent.length).toBe(sentBefore); // nothing more was sent
    for (const number of numbers) expect(JSON.stringify(logs)).not.toContain(number);
    for (const sms of t.sms.sent) expect(JSON.stringify(logs)).not.toContain(sms.message.match(/\d{6}/)![0]);
  });
});
