import { useMutation } from '@tanstack/react-query';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Flag } from '@/components/ui/Flags';
import { InlineError } from '@/components/ui/States';
import { authApi, type Country } from '@/lib/api/endpoints';
import { errorText } from '@/lib/error-text';
import { DIAL, displayNumber, looksLikeNumber, PLACEHOLDER } from '@/lib/phone';
import { useSession } from '@/lib/session';
import { StepHeader, StepIntro } from './StepHeader';

/** Screen 2: phone number. We send a 6-digit code by SMS. */
export function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const startOtp = useSession((s) => s.startOtp);
  const previous = useSession((s) => s.otp);
  const inputId = useId();
  const hintId = useId();

  const [country, setCountry] = useState<Country>(previous?.country ?? 'PT');
  const [number, setNumber] = useState(previous?.number ?? '');

  const request = useMutation({
    mutationFn: () => authApi.requestOtp({ country, number: number.trim() }),
    onSuccess: (res) => {
      const now = Date.now();
      startOtp({
        country,
        number: number.trim(),
        display: displayNumber(country, number),
        challengeId: res.challengeId,
        resendAt: now + res.resendInSec * 1000,
        expiresAt: now + res.expiresInSec * 1000,
        devCode: res.devCode,
      });
      navigate('/verify');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (looksLikeNumber(number) && !request.isPending) request.mutate();
  };

  const switchCountry = () => {
    setCountry((c) => (c === 'PT' ? 'BD' : 'PT'));
    setNumber('');
    request.reset();
  };

  return (
    <Screen className="bg-white">
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-7 pt-5" noValidate>
        <StepHeader step={1} backTo="/welcome" />
        <StepIntro step={1} title={t('auth.login.title')}>
          {t('auth.login.sub')}
        </StepIntro>

        <div className="mt-8 flex flex-col gap-2">
          <label htmlFor={inputId} className="text-[13px] font-bold text-muted">
            {t('auth.login.phoneLabel')}
          </label>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={switchCountry}
              aria-label={`${t('auth.login.changeCountry')}: ${DIAL[country]}, ${country === 'PT' ? t('auth.login.countryPT') : t('auth.login.countryBD')}`}
              className="flex h-14 items-center gap-2 rounded-[14px] border-[1.5px] border-line-2 bg-white px-3 text-[16px] font-bold"
            >
              <Flag country={country} />
              {DIAL[country]}
              <ChevronDown size={16} strokeWidth={2.4} className="text-muted" aria-hidden="true" />
            </button>
            <input
              id={inputId}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              autoFocus
              value={number}
              maxLength={20}
              onChange={(e) => setNumber(e.target.value)}
              placeholder={PLACEHOLDER[country]}
              aria-describedby={hintId}
              className="h-14 min-w-0 flex-1 rounded-[14px] border-[1.5px] border-brand bg-white px-4 text-[18px] font-semibold tracking-[0.5px] outline-none placeholder:font-medium"
            />
          </div>
          <div id={hintId} className="text-[13px] leading-[19px] text-muted-2">
            {country === 'PT' ? t('auth.login.hintPT') : t('auth.login.hintBD')}
          </div>
          <InlineError>{request.isError ? errorText(request.error) : null}</InlineError>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-brand-tint px-4 py-3.5">
          <ShieldCheck size={22} strokeWidth={2} className="mt-px flex-none text-brand" aria-hidden="true" />
          <div className="text-[14px] leading-5 text-ink-2">
            <strong className="font-bold">{t('auth.login.privacyBold')}</strong> {t('auth.login.privacyRest')}
          </div>
        </div>

        <div className="mt-auto flex flex-col gap-3.5 pt-6">
          <Button type="submit" size="lg" full disabled={!looksLikeNumber(number)} loading={request.isPending}>
            {request.isPending ? t('auth.login.sending') : t('auth.login.send')}
          </Button>
          <p className="m-0 text-center text-[13px] leading-[19px] text-muted-2">{t('auth.login.newHere')}</p>
        </div>
      </form>
    </Screen>
  );
}
