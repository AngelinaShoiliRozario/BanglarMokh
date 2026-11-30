export interface SmsProvider {
  send(toE164: string, message: string): Promise<void>;
}

const mask = (e164: string) => e164.slice(0, 4) + '*'.repeat(Math.max(0, e164.length - 7)) + e164.slice(-3);

/**
 * Development SMS: prints the message to the server console instead of sending it.
 * In production it NEVER prints the code (only a masked number), so a log leak cannot leak logins.
 * To go live, add a class here that calls your SMS company and pick it in buildDeps().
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
