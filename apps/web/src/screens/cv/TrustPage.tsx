import { BadgeCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Logo } from '@/components/ui/Logo';
import { ErrorState, Loading } from '@/components/ui/States';
import { ApiError } from '@/lib/api/http';
import { useTrustPage } from '@/lib/api/hooks/profile';
import { useNoIndex } from '@/lib/no-index';
import { fullDate } from '@/lib/work';
import { Gone } from './PublicCv';

/**
 * The page behind the QR code on a CV (/v/:code). It works without login and shows only two things: the name and the checks
 * that were really made, each with its date. It never shows a paper, a number, a phone or a photo.
 */
export function TrustPage() {
  const { t, i18n } = useTranslation();
  const { code } = useParams();
  const page = useTrustPage(code);
  useNoIndex(t('work.trustPage.pageTitle'));

  const gone = page.error instanceof ApiError && page.error.status === 404;

  return (
    <Screen className="bg-page">
      <header className="flex flex-none items-center gap-2.5 px-4 pb-1 pt-4">
        <Logo height={32} />
        <span className="text-base font-extrabold text-ink">{brand.name}</span>
      </header>
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-3">
        {page.isPending && <Loading className="py-16" />}
        {gone && <Gone title={t('work.trustPage.gone')} body={t('work.trustPage.goneBody')} />}
        {page.isError && !gone && <ErrorState error={page.error} onRetry={() => void page.refetch()} />}
        {page.data && (
          <>
            <div>
              <h1 className="m-0 break-words text-[21px] font-extrabold leading-snug text-ink">{t('work.trustPage.title', { name: page.data.name })}</h1>
              <p className="m-0 mt-1 text-sm leading-[21px] text-muted">{page.data.ticks.length > 0 ? t('work.trustPage.intro') : t('work.trustPage.none')}</p>
            </div>
            {page.data.ticks.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {page.data.ticks.map((tick) => (
                  <li key={tick.level} className="flex gap-3 rounded-2xl bg-white p-3.5">
                    <BadgeCheck size={24} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-ptGreen-600" />
                    <div className="min-w-0">
                      <p className="m-0 text-[15px] font-extrabold text-ink">
                        {t(`work.trust.levels.${tick.level}`)} <span className="font-semibold text-muted">· {fullDate(tick.at, i18n.language)}</span>
                      </p>
                      <p className="m-0 mt-1 text-sm leading-[21px] text-muted">{t(`work.trust.meaning.${tick.level}`)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="m-0 rounded-2xl bg-amber-50 p-3.5 text-[13px] font-semibold leading-[19px] text-amber-900">{t('work.trust.note')}</p>
            <p className="m-0 text-xs leading-[18px] text-muted-2">{t('work.trustPage.about')}</p>
          </>
        )}
      </main>
    </Screen>
  );
}
