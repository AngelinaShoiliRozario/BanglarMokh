import type { OtpRequestResponse } from '@banglarmokh/contracts';
import type { UserRow } from '../../db/index.js';
import { forbidden, tooMany, unauthorized, unprocessable, AppError } from '../../lib/errors.js';
import { hmacHex, randomOtp, randomToken, safeEqualHex, sha256Hex } from '../../lib/crypto.js';
import { newId } from '../../lib/ids.js';
import { normalizePhone } from '../../lib/phone.js';
import { addSeconds, nowIso, secondsBetween } from '../../lib/time.js';
import { SmsError } from '../../providers/sms.js';
import { signAccessToken } from '../../plugins/auth.js';
import type { Deps } from '../../types.js';

const OTP_TTL_SEC = 300; // a code works for 5 minutes
// The wait between codes and the "codes per hour" come from the config: they follow the mode (see config.ts).
const MAX_TRIES_PER_CODE = 5;
const REFRESH_GRACE_SEC = 10; // two browser tabs may refresh at the same moment

/** The two lines of the log we use. Fastify's logger fits; the default writes nothing. */
export interface AuthLog {
  warn: (obj: object, msg: string) => void;
  error: (obj: object, msg: string) => void;
}
const quiet: AuthLog = { warn: () => undefined, error: () => undefined };

export function createAuthService(deps: Deps, log: AuthLog = quiet) {
  const { db, config, sms } = deps;

  /** We never store the phone number. We store an HMAC of it: enough to recognise the person, useless to a thief. */
  const phoneHash = (e164: string) => hmacHex(config.keys.phone, e164);
  const codeHash = (challengeId: string, code: string) => hmacHex(config.keys.otp, `${challengeId}:${code}`);
  const invalidCode = () => new AppError(400, 'invalid_code', 'That code is not correct or has expired');

  async function requestOtp(input: { country: 'PT' | 'BD'; number: string }): Promise<OtpRequestResponse> {
    const phone = normalizePhone(input.country, input.number);
    if (!phone) throw unprocessable('invalid_phone', 'Please enter a valid mobile number');
    const ph = phoneHash(phone.e164);
    const now = nowIso();

    const last = config.otpResendCooldownSec > 0 ? await db.auth.otp.lastCreatedAt(ph) : undefined;
    if (last) {
      const wait = config.otpResendCooldownSec - secondsBetween(last, now);
      if (wait > 0) throw tooMany('Please wait a little before asking for a new code', wait);
    }
    if ((await db.auth.otp.countSince(ph, addSeconds(now, -3600))) >= config.otpMaxPerHour) {
      throw tooMany('Too many codes were sent to this number. Try again in an hour.', 3600);
    }

    // The daily limit for the whole app. Without it, bots could start thousands of paid SMS.
    const sentToday = await db.auth.otp.countAllSince(addSeconds(now, -86400));
    if (sentToday >= config.smsDailyLimit) {
      log.error({ limit: config.smsDailyLimit }, '[sms] the daily limit is reached: no login codes are sent until it drops. Check for bots.');
      throw new AppError(503, 'sms_limit', 'We cannot send codes right now. Please try again later.');
    }

    const id = newId();
    const code = randomOtp();
    await db.auth.otp.insert({
      id,
      phoneHash: ph,
      codeHash: codeHash(id, code),
      attempts: 0,
      expiresAt: addSeconds(now, OTP_TTL_SEC),
      consumedAt: null,
      createdAt: now,
    });
    try {
      await sms.send(phone.e164, `Your Banglarmokh code is ${code}. Never share it with anyone.`);
    } catch (err) {
      // The code was never sent, so it must not count against the person or be usable. The log says why, but never holds the number or the code.
      await db.auth.otp.remove(id);
      const why = err instanceof SmsError ? { reason: err.reason, status: err.status, providerCode: err.providerCode } : { reason: 'unknown' };
      log.error(why, '[sms] sending a login code failed');
      throw new AppError(503, 'sms_failed', 'We could not send the code. Please try again in a moment.');
    }
    // A warning once the app is at 80% of the daily limit, and an error at 100%, so someone is told before the money runs out.
    const used = sentToday + 1;
    if (used === Math.ceil(config.smsDailyLimit * 0.8)) log.warn({ used, limit: config.smsDailyLimit }, '[sms] 80% of the daily limit of login codes is used');
    if (used === config.smsDailyLimit) log.error({ used, limit: config.smsDailyLimit }, '[sms] the daily limit of login codes is now reached');

    return {
      challengeId: id,
      expiresInSec: OTP_TTL_SEC,
      resendInSec: config.otpResendCooldownSec,
      ...(config.devOtpEcho && !config.isProd ? { devCode: code } : {}),
    };
  }

  /**
   * One login = one "family" of refresh tokens. The first token lasts the most that is allowed (10 days at most). Every token that
   * replaces it (see refresh) is NOT given a fresh 10 days: it ends at the same moment as the token it replaces (`notAfter`).
   * So the login ends 10 days after the person typed the code, however often the app is used. After that: a new code.
   */
  async function issueSession(userId: string, familyId: string | null, userAgent: string | undefined, notAfter?: string) {
    const refreshToken = randomToken(32);
    const now = nowIso();
    const full = addSeconds(now, config.refreshTtlSec);
    const expiresAt = notAfter && notAfter < full ? notAfter : full; // ISO times compare as text
    await db.auth.sessions.insert({
      id: newId(),
      userId,
      familyId: familyId ?? newId(),
      tokenHash: sha256Hex(refreshToken),
      userAgent: userAgent ? userAgent.slice(0, 200) : null,
      expiresAt,
      revokedAt: null,
      createdAt: now,
    });
    return { refreshToken, expiresAt };
  }

  async function verifyOtp(
    input: { country: 'PT' | 'BD'; number: string; challengeId: string; code: string },
    userAgent: string | undefined,
  ): Promise<{ user: UserRow; isNewUser: boolean; accessToken: string; refreshToken: string; refreshExpiresAt: string }> {
    const phone = normalizePhone(input.country, input.number);
    if (!phone) throw unprocessable('invalid_phone', 'Please enter a valid mobile number');
    const ph = phoneHash(phone.e164);
    const now = nowIso();

    const ch = await db.auth.otp.byId(input.challengeId);
    // One error for every wrong case, so attackers learn nothing.
    if (!ch || ch.phoneHash !== ph || ch.consumedAt || ch.expiresAt <= now) throw invalidCode();

    // Count the try BEFORE checking the code, so many parallel guesses cannot beat the limit.
    const tries = await db.auth.otp.addAttempt(ch.id);
    if (tries > MAX_TRIES_PER_CODE) throw tooMany('Too many wrong tries. Please ask for a new code.');
    if (!safeEqualHex(codeHash(ch.id, input.code), ch.codeHash)) throw invalidCode();
    if (!(await db.auth.otp.consume(ch.id, now))) throw invalidCode(); // used in the same moment by someone else

    let user = await db.users.byPhoneHash(ph);
    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      try {
        await db.users.insert({ id: newId(), phoneHash: ph, phoneCountry: phone.country, now });
      } catch (e) {
        // Two verifications at the same moment: the other one created the person first. That is fine.
        if (!(await db.users.byPhoneHash(ph))) throw e;
        isNewUser = false;
      }
      user = await db.users.byPhoneHash(ph);
    }
    if (!user) throw unauthorized();
    if (user.status === 'suspended') throw forbidden('This account is suspended', 'account_suspended');
    if (user.status !== 'active') throw unauthorized();

    const session = await issueSession(user.id, null, userAgent);
    const accessToken = await signAccessToken(deps, user.id);
    return { user, isNewUser, accessToken, refreshToken: session.refreshToken, refreshExpiresAt: session.expiresAt };
  }

  /**
   * Refresh tokens are used ONCE and replaced by a new one (rotation).
   * If an old token is shown again, someone copied it: the whole login family is cancelled.
   * The new token ends when the old one would have ended: a login never grows past its first 10 days.
   */
  async function refresh(
    token: string,
    userAgent: string | undefined,
  ): Promise<{ accessToken: string; refreshToken: string; refreshExpiresAt: string }> {
    const row = await db.auth.sessions.byTokenHash(sha256Hex(token));
    if (!row) throw unauthorized();
    const now = nowIso();
    if (row.revokedAt) {
      if (secondsBetween(row.revokedAt, now) > REFRESH_GRACE_SEC) await db.auth.sessions.revokeFamily(row.familyId, now);
      throw unauthorized();
    }
    if (row.expiresAt <= now) throw unauthorized();
    if (!(await db.auth.sessions.revoke(row.id, now))) {
      await db.auth.sessions.revokeFamily(row.familyId, now);
      throw unauthorized();
    }
    const user = await db.users.byId(row.userId);
    if (!user || user.status !== 'active') throw unauthorized();
    const next = await issueSession(user.id, row.familyId, userAgent, row.expiresAt);
    return { accessToken: await signAccessToken(deps, user.id), refreshToken: next.refreshToken, refreshExpiresAt: next.expiresAt };
  }

  async function logout(token: string): Promise<void> {
    const row = await db.auth.sessions.byTokenHash(sha256Hex(token));
    if (row) await db.auth.sessions.revokeFamily(row.familyId, nowIso());
  }

  return { requestOtp, verifyOtp, refresh, logout };
}
