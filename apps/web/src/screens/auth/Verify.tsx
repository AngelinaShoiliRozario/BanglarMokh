import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { InlineError } from '@/components/ui/States';
import { authApi } from '@/lib/api/endpoints';
import { meApi } from '@/lib/api/endpoints';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock } from '@/lib/format';
import { currentLang } from '@/i18n';
import { useSession } from '@/lib/session';
import { StepHeader, StepIntro } from './StepHeader';

const LENGTH = 6;

/** Screen 3: type the 6-digit code from the SMS. */
export function Verify() {
  const otp = useSession((s) => s.otp);
  if (!otp) return <Navigate to="/login" replace />;
  // No "key" here: asking for a new code changes the request, and the "New code sent" note must stay on the screen.
  return <VerifyForm />;
}

function VerifyForm() {
  const { t } = useTranslation();
  const otp = useSession((s) => s.otp);
  const startOtp = useSession((s) => s.startOtp);
  const signedIn = useSession((s) => s.signedIn);
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [justResent, setJustResent] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // One tick per second for the "Resend code in 0:42" counter.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const verify = useMutation({
    mutationFn: (value: string) => {
      if (!otp) throw new Error('no otp');
      return authApi.verifyOtp({ country: otp.country, number: otp.number, challengeId: otp.challengeId, code: value });
    },
    onSuccess: (res) => {
      // A new person keeps the language chosen on the first screen.
      if (res.isNewUser && res.user.uiLang !== currentLang()) {
        void meApi.update({ uiLang: currentLang() }).catch(() => undefined);
      }
      signedIn(res);
    },
    onError: () => {
      setCode('');
      input.current?.focus();
    },
  });

  const resend = useMutation({
    mutationFn: () => {
      if (!otp) throw new Error('no otp');
      return authApi.requestOtp({ country: otp.country, number: otp.number });
    },
    onSuccess: (res) => {
      if (!otp) return;
      const at = Date.now();
      setJustResent(true);
      setTimeout(() => setJustResent(false), 6000);
      setCode('');
      verify.reset();
      startOtp({ ...otp, challengeId: res.challengeId, resendAt: at + res.resendInSec * 1000, expiresAt: at + res.expiresInSec * 1000, devCode: res.devCode });
      // The next thing to do is to type the new code.
      input.current?.focus();
    },
  });

  if (!otp) return null;
  const waitMs = Math.max(0, otp.resendAt - now);
  const canResend = waitMs === 0 && !resend.isPending;

  const submit = (value: string) => {
    if (value.length === LENGTH && !verify.isPending) verify.mutate(value);
  };

  const onChange = (raw: string) => {
    const next = raw.replace(/\D/g, '').slice(0, LENGTH);
    setCode(next);
    if (verify.isError) verify.reset();
    // The phone often fills the code by itself from the SMS: send it right away.
    if (next.length === LENGTH) submit(next);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(code);
  };

  const error = verify.isError ? errorText(verify.error) : resend.isError ? errorText(resend.error) : null;

  return (
    <Screen className="bg-white">
      <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-7 pt-5" noValidate>
        <StepHeader step={2} backTo="/login" />
        <StepIntro step={2} title={t('auth.verify.title')}>
          <Trans i18nKey="auth.verify.sentTo" values={{ phone: otp.display }} components={{ b: <strong className="font-bold text-ink" /> }} />{' '}
          <Link to="/login" className="font-bold text-brand underline">
            {t('auth.verify.change')}
          </Link>
        </StepIntro>

        <div className="relative mt-8">
          <label htmlFor={inputId} className="sr-only-label">
            {t('auth.verify.codeLabel')}
          </label>
          <div className="flex justify-between gap-2" aria-hidden="true">
            {Array.from({ length: LENGTH }, (_, i) => {
              const filled = i < code.length;
              const active = i === code.length;
              return (
                <div
                  key={i}
                  className={cn(
                    'flex h-[60px] flex-1 items-center justify-center rounded-[14px] border-[1.5px] text-[24px] font-extrabold',
                    active ? 'border-brand bg-white' : filled ? 'border-brand-soft bg-brand-tint-2' : 'border-line-2 bg-white',
                    verify.isError && 'border-danger',
                  )}
                >
                  {code[i] ?? ''}
                </div>
              );
            })}
          </div>
          <input
            ref={input}
            id={inputId}
            value={code}
            onChange={(e) => onChange(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={LENGTH}
            autoFocus
            aria-invalid={verify.isError || undefined}
            className="absolute inset-0 h-full w-full cursor-text bg-transparent text-[16px] text-transparent caret-transparent opacity-0 outline-none"
          />
        </div>

        {error && (
          <div className="mt-3">
            <InlineError>{error}</InlineError>
          </div>
        )}

        <div className="mt-[18px] flex min-h-10 items-center justify-between">
          <div className="text-[14px] text-muted" aria-live="polite">
            {justResent ? t('auth.verify.resent') : canResend ? '' : t('auth.verify.resendIn', { time: clock(Math.ceil(waitMs / 1000)) })}
          </div>
          <Button variant="tile" disabled={!canResend} loading={resend.isPending} onClick={() => resend.mutate()} className="h-10 px-3.5">
            {t('auth.verify.resend')}
          </Button>
        </div>

        {otp.devCode && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-dashed border-brand-soft bg-brand-tint-2 px-4 py-2.5 text-[13px] font-semibold text-ink-2">
            <span>{t('auth.verify.devNote', { code: otp.devCode })}</span>
            <Button variant="outline" size="sm" onClick={() => onChange(otp.devCode ?? '')}>
              {t('auth.verify.devFill')}
            </Button>
          </div>
        )}

        <div className="mt-7 rounded-2xl bg-page px-4 py-3.5 text-[14px] leading-5 text-muted">{t('auth.verify.help')}</div>

        <div className="mt-auto pt-6">
          <Button type="submit" size="lg" full disabled={code.length !== LENGTH} loading={verify.isPending}>
            {verify.isPending ? t('auth.verify.verifying') : t('auth.verify.verify')}
          </Button>
        </div>
      </form>
    </Screen>
  );
}
