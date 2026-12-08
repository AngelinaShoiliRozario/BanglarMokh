import type { Config } from '../config.js';

export interface SmsProvider {
  send(toE164: string, message: string): Promise<void>;
}

const mask = (e164: string) => e164.slice(0, 4) + '*'.repeat(Math.max(0, e164.length - 7)) + e164.slice(-3);

/**
 * Development SMS: prints the message to the server console instead of sending it.
 * In production it NEVER prints the code (only a masked number), so a log leak cannot leak logins.
 * The server refuses to start in production with this provider, because it cannot send anything.
 */
export class ConsoleSms implements SmsProvider {
  constructor(
    private readonly isProd: boolean,
    private readonly write: (line: string) => void = (l) => console.log(l),
  ) {}
  async send(toE164: string, message: string): Promise<void> {
    this.write(this.isProd ? `[sms] to ${mask(toE164)}: (message hidden in production)` : `[sms] to ${mask(toE164)}: ${message}`);
  }
}

/** Why a message was not sent. The text never holds the phone number or the code, so it is safe to write to a log. */
export class SmsError extends Error {
  constructor(
    readonly reason: 'country' | 'network' | 'timeout' | 'provider',
    message: string,
    readonly status?: number,
    readonly providerCode?: number,
  ) {
    super(message);
    this.name = 'SmsError';
  }
}

/** We serve only Portugal (+351) and Bangladesh (+880). Any other number is refused here as well, whatever the caller did before. */
const SERVED_PREFIXES = ['+351', '+880'];

export interface TwilioOptions {
  accountSid: string;
  authToken: string;
  /** A phone number, or a sender name of 3 to 11 letters and digits. */
  from?: string;
  messagingServiceSid?: string;
}

/**
 * Sends real SMS with Twilio's plain web address (no extra package). Settings: see TWILIO_* in the README.
 * Safe by design: the phone number and the message are never written to a log or put into an error text,
 * a redirect is never followed (it could carry the password to another site), and a slow answer is cut after 10 seconds.
 * To use another SMS company, write another class with the same send() and choose it in buildSms().
 */
export class TwilioSms implements SmsProvider {
  constructor(
    private readonly options: TwilioOptions,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
  ) {}

  async send(toE164: string, message: string): Promise<void> {
    if (!SERVED_PREFIXES.some((p) => toE164.startsWith(p))) throw new SmsError('country', 'This country is not served');
    const body = new URLSearchParams({ To: toE164, Body: message });
    if (this.options.messagingServiceSid) body.set('MessagingServiceSid', this.options.messagingServiceSid);
    else if (this.options.from) body.set('From', this.options.from);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.options.accountSid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.options.accountSid}:${this.options.authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
        redirect: 'error',
        signal: controller.signal,
      });
    } catch {
      throw new SmsError(controller.signal.aborted ? 'timeout' : 'network', controller.signal.aborted ? 'The SMS company did not answer in time' : 'The SMS company could not be reached');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 200 || res.status === 201) return;
    let providerCode: number | undefined;
    try {
      const json = (await res.json()) as { code?: unknown };
      if (typeof json.code === 'number') providerCode = json.code;
    } catch {
      /* the answer had no JSON: the status is enough */
    }
    throw new SmsError('provider', `The SMS company refused the message (HTTP ${res.status})`, res.status, providerCode);
  }
}

/** The one place that decides which SMS company is used. */
export function buildSms(config: Config): SmsProvider {
  if (config.smsProvider === 'twilio' && config.twilio) return new TwilioSms(config.twilio);
  return new ConsoleSms(config.isProd);
}
