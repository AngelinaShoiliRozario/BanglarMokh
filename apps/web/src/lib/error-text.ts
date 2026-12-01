import i18n from '@/i18n';
import { ApiError } from './api/http';

/** Turns any error into a short, friendly sentence in the language the person chose. */
export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isNetwork) return i18n.t('common.errors.network');
    const key = `common.errors.${error.code}`;
    if (i18n.exists(key)) return i18n.t(key as 'common.errors.generic');
    if (error.status === 429) return i18n.t('common.errors.rate_limited');
    if (error.status === 413) return i18n.t('common.errors.http_413');
    if (error.status === 401) return i18n.t('common.errors.unauthorized');
    if (error.status === 403) return i18n.t('common.errors.forbidden');
    if (error.status === 404) return i18n.t('common.errors.not_found');
  }
  return i18n.t('common.errors.generic');
}
