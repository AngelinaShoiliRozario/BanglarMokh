import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { ButtonLink } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { cn } from '@/lib/cn';
import { currentLang, LANGS, LANG_NAMES, setLang } from '@/i18n';

/** Screen 1: pick a language, then start. */
export function Welcome() {
  const { t } = useTranslation();
  const lang = currentLang();

  return (
    <Screen tone="hero" className="overflow-hidden bg-brand">
      <svg aria-hidden="true" className="pointer-events-none absolute left-0 top-0" width="390" height="520" viewBox="0 0 390 520">
        <defs>
          <pattern id="bm-tile" width="52" height="52" patternUnits="userSpaceOnUse">
            <path d="M26 5 L47 26 L26 47 L5 26 Z" fill="none" stroke="#FFFFFF" strokeOpacity="0.08" strokeWidth="1.5" />
            <circle cx="26" cy="26" r="7" fill="none" stroke="#FFFFFF" strokeOpacity="0.08" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="5" fill="#FFFFFF" fillOpacity="0.06" />
            <circle cx="52" cy="0" r="5" fill="#FFFFFF" fillOpacity="0.06" />
            <circle cx="0" cy="52" r="5" fill="#FFFFFF" fillOpacity="0.06" />
            <circle cx="52" cy="52" r="5" fill="#FFFFFF" fillOpacity="0.06" />
          </pattern>
        </defs>
        <rect width="390" height="520" fill="url(#bm-tile)" />
      </svg>

      <div className="relative flex flex-1 flex-col items-center justify-center gap-4 px-6 pb-14 pt-10">
        {/* The logo has dark letters, so it sits on a white card on the green background. */}
        <div className="rounded-[28px] bg-white px-5 py-4 shadow-float">
          <Logo variant="full" height={190} priority label={t('auth.welcome.logoLabel', { app: brand.name })} className="h-[clamp(120px,24dvh,190px)] w-auto" />
        </div>
        <div className="text-center text-[15px] font-medium leading-[22px] text-[#D5EDE2]">{t('auth.welcome.tag')}</div>
      </div>

      <div className="relative flex flex-col gap-5 rounded-t-[28px] bg-white px-6 pb-6 pt-7">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[26px] font-extrabold leading-[33px] tracking-[-0.4px]">{t('auth.welcome.title')}</h1>
          <p className="m-0 text-[15px] leading-[22px] text-muted">{t('auth.welcome.sub')}</p>
        </div>

        <div className="flex flex-col gap-2.5">
          <div id="lang-label" className="text-[13px] font-bold text-muted">
            {t('auth.welcome.choose')}
          </div>
          <div role="group" aria-labelledby="lang-label" className="flex gap-2">
            {LANGS.map((id) => {
              const on = id === lang;
              return (
                <button
                  key={id}
                  type="button"
                  lang={id}
                  aria-pressed={on}
                  onClick={() => setLang(id)}
                  className={cn('h-[46px] flex-1 rounded-[14px] border-[1.5px] text-[15px] font-bold', on ? 'border-brand bg-brand-tint text-brand' : 'border-line-2 bg-white text-ink')}
                >
                  {LANG_NAMES[id]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <ButtonLink to="/login" size="lg" full className="h-[54px]">
            {t('auth.welcome.cta')}
            <ArrowRight size={20} strokeWidth={2.2} aria-hidden="true" />
          </ButtonLink>
          <ButtonLink to="/login" variant="ghost" full className="h-[46px] font-semibold">
            {t('auth.welcome.login')}
          </ButtonLink>
        </div>

        <p className="m-0 text-center text-[12px] leading-[17px] text-muted-2">{t('auth.welcome.terms')}</p>
      </div>
    </Screen>
  );
}
