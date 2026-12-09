import type { CvDocument } from '@banglarmokh/contracts';
import { useMemo } from 'react';
import { brand } from '@/brand';
import { QrCode } from '@/components/ui/QrCode';
import { mediaSrc } from '@/lib/api/http';
import { cn } from '@/lib/cn';
import { cityLabel } from '@/lib/format';
import i18n from '@/i18n';
import { fullDate, languageLine, periodText, trustAddress } from '@/lib/work';

/**
 * The CV as a sheet of paper. It is drawn in the language OF THE CV (Portuguese, English or Bangla), not in the language of
 * the app: a Bangla speaker who sends a Portuguese CV must get Portuguese headings. The same paper is used for the preview,
 * for the printed or saved PDF, and for the page a private link opens.
 *
 * Everything on it is plain text. Nothing the person typed is ever put into the page as HTML.
 */
export function CvPaper({ doc, className }: { doc: CvDocument; className?: string }) {
  const t = useMemo(() => i18n.getFixedT(doc.lang), [doc.lang]);
  const lang = doc.lang;
  const city = cityLabel(t, doc.city);
  const photo = mediaSrc(doc.photoUrl);
  const empty = !doc.trade && doc.skills.length === 0 && doc.languages.length === 0 && doc.history.length === 0 && doc.training.length === 0 && !doc.about;
  const heading = 'm-0 mb-1.5 border-b border-slate-300 pb-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-slate-600';

  return (
    <article lang={lang} aria-label={`${t('work.paper.title')}: ${doc.name}`} className={cn('cv-paper flex flex-col gap-4 bg-white p-5 text-[13px] leading-[19px] text-black', className)}>
      <header className="flex items-start gap-4">
        {photo && <img src={photo} alt={t('work.paper.photoAlt', { name: doc.name })} className="h-24 w-24 flex-none rounded-lg object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500">{t('work.paper.title')}</p>
          <h1 className="m-0 break-words text-[22px] font-extrabold leading-tight">{doc.name}</h1>
          {lang === 'bn' && doc.nameBn && (
            <p lang="bn" className="m-0 break-words text-[15px] font-semibold">
              {doc.nameBn}
            </p>
          )}
          {doc.trade && <p className="m-0 mt-0.5 break-words text-[15px] font-bold">{doc.trade}</p>}
          {city && <p className="m-0 text-slate-700">{city}</p>}
          <p className="m-0 mt-1 break-words font-semibold">{doc.phone ?? t('work.paper.contactVia', { app: brand.name })}</p>
        </div>
        {doc.trustCode && (
          <div className="flex w-[84px] flex-none flex-col items-center gap-1">
            <QrCode value={trustAddress(window.location.origin, doc.trustCode)} label={t('work.paper.scan')} size={84} />
            <span className="text-center text-[9px] leading-tight text-slate-600">{t('work.paper.scan')}</span>
          </div>
        )}
      </header>

      {doc.ticks.length > 0 && (
        <p className="m-0 text-[12px] font-semibold text-slate-800">
          <span aria-hidden="true">✓ </span>
          {t('work.paper.checks', { app: brand.name })}:{' '}
          {doc.ticks.map((tick) => `${t(`work.paper.levels.${tick.level}`)} (${fullDate(tick.at, lang)})`).join(', ')}
        </p>
      )}

      {empty && <p className="m-0 text-slate-600">{t('work.overview.none')}</p>}

      {doc.about && (
        <section className="cv-item">
          <h2 className={heading}>{t('work.paper.about')}</h2>
          <p className="m-0 whitespace-pre-line break-words">{doc.about}</p>
        </section>
      )}

      {doc.languages.length > 0 && (
        <section className="cv-item">
          <h2 className={heading}>{t('work.paper.languages')}</h2>
          <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-0.5 p-0">
            {doc.languages.map((l) => (
              <li key={l.name}>{languageLine(t, l, 'paper')}</li>
            ))}
          </ul>
        </section>
      )}

      {doc.skills.length > 0 && (
        <section className="cv-item">
          <h2 className={heading}>{t('work.paper.skills')}</h2>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {doc.skills.map((skill) => (
              <li key={skill} className="rounded-full border border-slate-400 px-2.5 py-0.5 text-[12px] font-semibold">
                {skill}
              </li>
            ))}
          </ul>
        </section>
      )}

      {doc.history.length > 0 && (
        <section>
          <h2 className={heading}>{t('work.paper.history')}</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {doc.history.map((w, i) => (
              <li key={`${w.title}-${w.startMonth}-${i}`} className="cv-item">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words font-extrabold">{w.title}</span>
                  <span className="flex-none whitespace-nowrap text-[12px] text-slate-700">{periodText(w.startMonth, w.endMonth, lang, t('work.paper.now'))}</span>
                </div>
                <div className="break-words text-slate-800">
                  {[w.employer, w.city ? cityLabel(t, w.city) : ''].filter(Boolean).join(', ')}
                  {w.confirmed && <span className="font-semibold"> · {t('work.paper.confirmed')}</span>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {doc.training.length > 0 && (
        <section>
          <h2 className={heading}>{t('work.paper.training')}</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {doc.training.map((c, i) => (
              <li key={`${c.title}-${i}`} className="cv-item">
                <span className="break-words font-extrabold">{c.title}</span>
                <div className="break-words text-slate-800">
                  {[t(`work.paper.kind.${c.kind}`), c.issuer, c.year ? String(c.year) : '', c.validUntil ? t('work.paper.validUntil', { date: fullDate(c.validUntil, lang) }) : ''].filter(Boolean).join(' · ')}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-1 border-t border-slate-300 pt-2 text-[10px] text-slate-500">{t('work.paper.made', { app: brand.name, date: fullDate(doc.generatedAt, lang) })}</footer>
    </article>
  );
}
