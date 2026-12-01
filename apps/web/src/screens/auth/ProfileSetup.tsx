import { useMutation } from '@tanstack/react-query';
import { Camera, Lock, Plus } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { InlineError, Spinner } from '@/components/ui/States';
import { meApi, uploadsApi } from '@/lib/api/endpoints';
import { mediaSrc } from '@/lib/api/http';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { currentLang } from '@/i18n';
import { useSession } from '@/lib/session';
import { cities, districts } from '@banglarmokh/contracts/constants';
import { StepHeader, StepIntro } from './StepHeader';

type City = (typeof cities)[number];
type District = (typeof districts)[number];

/** Screen 4: name, photo and city. Only these three are public. */
export function ProfileSetup() {
  const me = useSession((s) => s.me);
  if (me?.onboarded) return <Navigate to="/" replace />;
  return <SetupForm />;
}

function SetupForm() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const setMe = useSession((s) => s.setMe);
  const nameId = useId();
  const file = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(me?.name ?? '');
  const [city, setCity] = useState<City | null>(null);
  const [district, setDistrict] = useState<District | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(me?.avatarUrl ?? null);

  const upload = useMutation({
    mutationFn: (f: File) => uploadsApi.upload('image', f, f.name),
    onSuccess: (res) => setAvatarUrl(res.url),
  });

  const save = useMutation({
    mutationFn: () =>
      meApi.update({
        name: name.trim(),
        city: city ?? undefined,
        district: district ?? null,
        avatarUrl: avatarUrl ?? undefined,
        uiLang: currentLang(),
      }),
    // The router moves to the home screen by itself as soon as the profile counts as finished.
    onSuccess: (updated) => setMe(updated),
  });

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) upload.mutate(f);
  };

  const ready = name.trim().length >= 2 && city !== null;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !save.isPending) save.mutate();
  };
  const photo = mediaSrc(avatarUrl);
  const error = save.isError ? errorText(save.error) : upload.isError ? errorText(upload.error) : null;

  return (
    <Screen className="bg-white">
      <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-7 pt-5" noValidate>
        <StepHeader step={3} backTo="/login" />
        <StepIntro step={3} title={t('auth.setup.title')} compact>
          {t('auth.setup.sub')}
        </StepIntro>

        <div className="mt-6 flex items-center gap-4">
          <button
            type="button"
            onClick={() => file.current?.click()}
            aria-label={photo ? t('auth.setup.changePhoto') : t('auth.setup.addPhoto')}
            className={cn('relative flex h-[88px] w-[88px] flex-none items-center justify-center rounded-full border-2 border-dashed bg-page', photo ? 'border-white' : 'border-placeholder')}
          >
            {photo ? (
              <img src={photo} alt={t('auth.setup.photoAlt')} className="h-[84px] w-[84px] rounded-full object-cover" />
            ) : upload.isPending ? (
              <Spinner />
            ) : (
              <Camera size={30} strokeWidth={1.8} className="text-muted" aria-hidden="true" />
            )}
            <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white bg-brand text-white">
              <Plus size={14} strokeWidth={3} />
            </span>
          </button>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPick} tabIndex={-1} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label htmlFor={nameId} className="text-[13px] font-bold text-muted">
              {t('auth.setup.nameLabel')}
            </label>
            <input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoComplete="name"
              className="h-[52px] w-full rounded-[14px] border-[1.5px] border-line-2 bg-white px-3.5 text-[16px] font-semibold outline-none focus:border-brand"
            />
          </div>
        </div>

        <section className="mt-6 flex flex-col gap-2.5" aria-labelledby="city-label">
          <div id="city-label" className="text-[13px] font-bold text-muted">
            {t('auth.setup.livePT')}
          </div>
          <div className="flex flex-wrap gap-2">
            {cities.map((c) => (
              <Chip key={c} selected={city === c} onSelect={() => setCity(c)} className="h-10">
                {t(`common.cities.${c}`)}
              </Chip>
            ))}
          </div>
        </section>

        <section className="mt-[22px] flex flex-col gap-2.5" aria-labelledby="district-label">
          <div id="district-label" className="text-[13px] font-bold text-muted">
            {t('auth.setup.home')} <span className="font-medium">{t('auth.setup.optional')}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {districts.map((d) => (
              <Chip key={d} selected={district === d} onSelect={() => setDistrict(district === d ? null : d)} className="h-10">
                {t(`common.districts.${d}`)}
              </Chip>
            ))}
          </div>
        </section>

        <div className="mt-[22px] flex items-center gap-2.5 text-[13px] leading-[19px] text-muted">
          <Lock size={18} strokeWidth={2} className="flex-none" aria-hidden="true" />
          {t('auth.setup.publicNote')}
        </div>

        <div className="mt-auto flex flex-col gap-3 pt-6">
          <InlineError>{error}</InlineError>
          {name.trim().length > 0 && name.trim().length < 2 && <InlineError>{t('auth.setup.nameTooShort')}</InlineError>}
          <Button type="submit" size="lg" full disabled={!ready || upload.isPending} loading={save.isPending}>
            {save.isPending ? t('auth.setup.saving') : t('auth.setup.finish', { app: brand.name })}
          </Button>
        </div>
      </form>
    </Screen>
  );
}
