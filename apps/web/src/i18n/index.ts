import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { bn } from './locales/bn';
import { en } from './locales/en';
import { pt } from './locales/pt';

export type Lang = 'en' | 'bn' | 'pt';
export const LANGS: readonly Lang[] = ['bn', 'en', 'pt'] as const;
/** Language names are always written in their own language, so everybody can find theirs. */
export const LANG_NAMES: Record<Lang, string> = { bn: 'বাংলা', en: 'English', pt: 'Português' };

/** Not secret: only remembers the chosen language on this device. */
const LANG_KEY = 'bm_lang';

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'bn' || value === 'pt';
}

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* storage can be blocked: ignore */
  }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'en').toLowerCase();
  if (nav.startsWith('bn')) return 'bn';
  if (nav.startsWith('pt')) return 'pt';
  return 'en';
}

export function currentLang(): Lang {
  return isLang(i18n.language) ? i18n.language : 'en';
}

export function setLang(lang: Lang): void {
  void i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
}

const initial = detectLang();
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, bn: { translation: bn }, pt: { translation: pt } },
  lng: initial,
  fallbackLng: 'en',
  // React already escapes everything it renders, so i18next must not escape a second time.
  interpolation: { escapeValue: false },
  returnNull: false,
});
if (typeof document !== 'undefined') document.documentElement.lang = initial;

export default i18n;
