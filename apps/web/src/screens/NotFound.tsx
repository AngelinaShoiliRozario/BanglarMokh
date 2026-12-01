import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { ButtonLink } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <Screen className="items-center justify-center gap-4 bg-white px-8 text-center">
      <Logo height={56} />
      <h1 className="m-0 text-[24px] font-extrabold">{t('shell.notFound.title')}</h1>
      <p className="m-0 text-[15px] leading-[22px] text-muted">{t('shell.notFound.body')}</p>
      <ButtonLink to="/" size="lg">
        {t('shell.notFound.home')}
      </ButtonLink>
    </Screen>
  );
}
