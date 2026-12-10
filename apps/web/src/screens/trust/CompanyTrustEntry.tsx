import type { MyCompany } from '@banglarmokh/contracts';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '@/components/ui/Button';
import { useCompanyChecks, useTrustFeatures } from '@/lib/api/hooks/trust';
import { paths } from '@/lib/paths';

/**
 * On the company screen: the way in to the company checks, the papers workers allowed, and the page that workers see. It shows only the
 * parts that are switched on, and nothing at all while every part is off (or while the server has not answered yet).
 */
export function CompanyTrustEntry({ company }: { company: MyCompany }) {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const checks = useCompanyChecks(features.companyChecks);
  if (!features.ready || (!features.companyChecks && !features.privateDocuments)) return null;
  const items = checks.data?.items ?? [];
  const done = items.filter((i) => i.status === 'ok').length;

  return (
    <section aria-label={t('companyTrust.entry.title')} className="flex flex-col gap-2 rounded-[20px] bg-brand-tint p-4">
      <h2 className="m-0 text-[15px] font-extrabold text-ink">{t('companyTrust.entry.title')}</h2>
      {features.companyChecks && items.length > 0 && (
        <p className="m-0 text-xs leading-[18px] text-muted">
          {done === items.length ? t('companyTrust.entry.checksDone') : t('companyTrust.entry.checksProgress', { done, total: items.length })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {features.companyChecks && (
          <ButtonLink to={paths.companyChecks} size="sm" className="flex-1">
            {t('companyTrust.entry.checks')}
          </ButtonLink>
        )}
        {features.privateDocuments && (
          <ButtonLink to={paths.companyPapers} variant="outline" size="sm" className="flex-1">
            {t('companyTrust.entry.papers')}
          </ButtonLink>
        )}
      </div>
      {features.companyChecks && (
        <ButtonLink to={paths.companyPage(company.id)} variant="ghost" size="sm" className="-ml-3 self-start">
          {t('companyTrust.entry.page')}
        </ButtonLink>
      )}
    </section>
  );
}
