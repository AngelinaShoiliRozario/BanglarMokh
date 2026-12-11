import type { CvLang } from '@banglarmokh/contracts';

/** The first word of the PDF file name, in the language of the paper. Letters only. */
const FILE_WORD: Record<CvLang, string> = { pt: 'Curriculo', en: 'CV', bn: 'CV' };

/**
 * The browser proposes the page title as the file name of a PDF. Only letters, marks and numbers of the name are kept, so a name can
 * never add a slash, a dot, a quote or a tag to it. Marks (\p{M}) stay on purpose: Bangla vowel signs, and accents written as a
 * separate mark, are part of a name, and dropping them would turn "রফি" into "রফ_".
 */
export function cvFileName(fullName: string, lang: CvLang): string {
  const word = FILE_WORD[lang];
  const safe = fullName
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return safe ? `${word}_${safe}` : word;
}

/**
 * Opens the browser's print window ("Save as PDF" is done on the phone, so the paper is never sent to a server). The page shows only
 * the CV on paper (see `.cv-print` in the styles). The page title is changed for the moment of printing, so the PDF gets a safe name.
 */
export function printCv(fullName: string, lang: CvLang): void {
  const before = document.title;
  document.title = cvFileName(fullName, lang);
  window.addEventListener(
    'afterprint',
    () => {
      document.title = before;
    },
    { once: true },
  );
  window.print();
}
