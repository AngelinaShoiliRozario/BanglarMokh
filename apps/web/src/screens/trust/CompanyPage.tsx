import type { CompanyTrust } from '@banglarmokh/contracts';
import { BadgeCheck, Building2, Flag, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { ButtonLink } from '@/components/ui/Button';
import { ErrorState, Loading } from '@/components/ui/States';
import { TopBar } from '@/components/ui/TopBar';
import { ApiError } from '@/lib/api/http';
import { useCompanyTrust, useTrustFeatures } from '@/lib/api/hooks/trust';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { fullDate } from '@/lib/work';
import { Gone } from '../cv/PublicCv';
import { StatusChip } from './TrustCard';

/**
 * The page of one company or agency (/companies/:id), for a worker who wants to know who is behind a job. It shows only checks that a
 * person of our team did, each with its day, and never a paper or a number. A check that ran out is not shown. An agency also shows
 * the promise "workers pay €0" and counts that the app makes (the agency cannot type them).
 */
export function CompanyPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const features = useTrustFeatures();
  const trust = useCompanyTrust(id, features.companyChecks);
  const off = features.ready && !features.companyChecks;
  const gone = off || (trust.error instanceof ApiError && trust.error.status === 404);

  return (
    <Screen className="bg-page">
      <TopBar title={trust.data?.name ?? t('companyTrust.page.title')} fallback={paths.jobs} />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-4">
        {features.loading && <Loading className="py-16" />}
        {features.error !== null && !features.ready && <ErrorState error={features.error} onRetry={features.refetch} />}
        {gone && <Gone title={t('companyTrust.page.gone')} body={t('companyTrust.page.goneBody')} />}
        {features.ready && !off && trust.isPending && <Loading className="py-16" />}
        {trust.isError && !gone && <ErrorState error={trust.error} onRetry={() => void trust.refetch()} />}
        {trust.data && id && <Body trust={trust.data} id={id} />}
      </main>
    </Screen>
  );
}

function Body({ trust, id }: { trust: CompanyTrust; id: string }) {
  const { t, i18n } = useTranslation();
  const number = (n: number) => new Intl.NumberFormat(`${i18n.language}-u-nu-latn`).format(n);
  const agency = trust.agency;

  return (
    <>
      <section aria-label={trust.name} className="flex flex-col gap-2.5 rounded-2xl bg-white p-3.5 shadow-sm">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-brand-tint text-ptGreen-600">
            <Building2 size={24} />
          </span>
          <div className="min-w-0">
            <h2 className="m-0 break-words text-lg font-extrabold leading-snug text-ink">{trust.name}</h2>
            <p className="m-0 text-[13px] text-muted">{cityLabel(t, trust.city)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {trust.suspended ? (
            <StatusChip tone="bad">{t('companyTrust.page.suspended')}</StatusChip>
          ) : trust.verified ? (
            <StatusChip tone="good">{t('companyTrust.page.verified')}</StatusChip>
          ) : (
            <StatusChip tone="plain">{t('companyTrust.page.notVerified')}</StatusChip>
          )}
          {trust.kind === 'agency' && <StatusChip tone="plain">{t('companyTrust.page.agencyTag')}</StatusChip>}
        </div>
      </section>

      <section aria-label={t('companyTrust.page.checksTitle')} className="flex flex-col gap-2.5 rounded-2xl bg-white p-3.5 shadow-sm">
        <h2 className="m-0 text-base font-extrabold leading-snug text-ink">{t('companyTrust.page.checksTitle')}</h2>
        {trust.checks.length === 0 ? (
          <p className="m-0 text-sm font-semibold text-muted-2">{t('companyTrust.page.noChecks')}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {trust.checks.map((c) => (
              <li key={c.kind} className="flex items-start gap-2.5">
                <BadgeCheck size={20} strokeWidth={2.4} aria-hidden="true" className="mt-0.5 flex-none text-ptGreen-600" />
                <div className="min-w-0">
                  <p className="m-0 text-sm font-extrabold text-ink">{t(`companyTrust.page.check.${c.kind}`)}</p>
                  <p className="m-0 text-xs font-semibold text-muted-2">{t('companyTrust.checks.checkedOn', { date: fullDate(c.at, i18n.language) })}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 text-xs leading-[18px] text-muted-2">{t('companyTrust.page.honest')}</p>
      </section>

      {agency && (
        <section aria-label={t('companyTrust.page.agencyTitle')} className="flex flex-col gap-2 rounded-2xl bg-white p-3.5 shadow-sm">
          <h2 className="m-0 flex items-center gap-2 text-base font-extrabold leading-snug text-ink">
            <ShieldCheck size={20} aria-hidden="true" className="flex-none text-ptGreen-600" />
            {t('companyTrust.page.agencyTitle')}
          </h2>
          {agency.licenceNo ? (
            <>
              <p className="m-0 break-words text-sm font-bold text-ink">{t('companyTrust.page.licence', { no: agency.licenceNo })}</p>
              <p className="m-0 text-xs text-muted-2">{t('companyTrust.page.licenceHint')}</p>
            </>
          ) : (
            <p className="m-0 text-sm font-semibold text-muted-2">{t('companyTrust.page.noLicence')}</p>
          )}
          <div className="rounded-xl bg-brand-tint p-3">
            <p className="m-0 text-[15px] font-extrabold text-ptGreen-700">{t('companyTrust.page.pay')}</p>
            <p className="m-0 mt-0.5 text-[13px] leading-[19px] text-muted">{t('companyTrust.page.payBody')}</p>
          </div>
          <p className="m-0 text-sm font-semibold text-ink">{t('companyTrust.page.placed', { n: number(agency.placed) })}</p>
          <p className="m-0 text-sm font-semibold text-ink">{t('companyTrust.page.complaints', { n: number(agency.openComplaints) })}</p>
        </section>
      )}

      <ButtonLink to={paths.report('company', id)} variant="outline" size="lg" full icon={<Flag size={18} aria-hidden="true" />}>
        {trust.kind === 'agency' ? t('companyTrust.page.reportFee') : t('companyTrust.page.report')}
      </ButtonLink>
    </>
  );
}
