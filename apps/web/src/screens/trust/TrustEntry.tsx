import { useTranslation } from 'react-i18next';
import { ButtonLink } from '@/components/ui/Button';
import { useTrustFeatures } from '@/lib/api/hooks/trust';
import { paths } from '@/lib/paths';

/**
 * On my own profile: the way in to "My checks" and "My papers". It shows only the parts that are switched on, and nothing at all
 * while every part is off (or while the server has not answered yet), so a person is never led to a page that is not open.
 */
export function TrustEntry() {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const checks = features.verification || features.references;
  if (!features.ready || (!checks && !features.privateDocuments)) return null;
  return (
    <section aria-label={t('checks.entry.title')} className="mb-3 flex flex-col gap-2 rounded-2xl bg-brand-tint p-3.5">
      <h2 className="m-0 text-[15px] font-extrabold text-ink">{t('checks.entry.title')}</h2>
      <p className="m-0 text-xs leading-[18px] text-muted">{t('checks.entry.body')}</p>
      <div className="flex gap-2">
        {checks && (
          <ButtonLink to={paths.verify} size="sm" className="flex-1">
            {t('checks.title')}
          </ButtonLink>
        )}
        {features.privateDocuments && (
          <ButtonLink to={paths.documents} variant="outline" size="sm" className="flex-1">
            {t('papers.title')}
          </ButtonLink>
        )}
      </div>
    </section>
  );
}
