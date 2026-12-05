import type { PutCvBody } from '@banglarmokh/contracts';
import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FIELD, Field } from '@/components/market/Field';
import { Fa } from '@/components/ui/Fa';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useCv, usePutCv } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { useSession } from '@/lib/session';

/**
 * The CV is a Portuguese paper for Portuguese employers, so its headings are always Portuguese,
 * whatever language the app is in. They are fixed on purpose and are not part of the translations.
 */
const PT = { title: 'Currículo Vitae', contact: 'Contacto', city: 'Cidade', legal: 'Situação legal', skills: 'Competências' } as const;

/** The same rule the server uses for a phone number (numbers, spaces, brackets, dashes and one + at the start). */
const PHONE = /^\+?[0-9 ()-]{6,20}$/;

type Values = PutCvBody;
type Checked = 'fullName' | 'phone' | 'city' | 'skills';

/** A box of the CV card: the design uses px-2.5 and bold letters here. */
const CV_FIELD = cn(FIELD, 'px-2.5 py-1.5 font-semibold');

/** Which boxes are not good yet. Mirrors the checks of the server, so a saved CV is never refused for a reason shown nowhere. */
function problems(v: Values): Record<Checked, boolean> {
  return {
    fullName: v.fullName.trim().length < 2,
    phone: !PHONE.test(v.phone.trim()),
    city: v.city.trim().length < 2,
    skills: v.skills.trim().length < 2,
  };
}

/**
 * "1-Click Portuguese CV Builder": five boxes, a live preview that changes while you type, a Save button
 * and a print button (the browser's "Save as PDF"). Nothing leaves the phone until the person taps Save,
 * and only companies the person applies to ever get a copy.
 */
export function CvBuilder() {
  const { t } = useTranslation();
  const cv = useCv();

  return (
    <section id="cv" aria-labelledby="cv-heading" className="mx-3 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 id="cv-heading" className="m-0 flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
          <Fa name="wand-magic-sparkles" className="text-ptGreen-600" />
          {t('cv.heading')}
        </h3>
        <span className="shrink-0 rounded-sm bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-ptGreen-700">{t('cv.live')}</span>
      </div>
      {cv.isPending && (
        <div role="status" aria-busy="true" className="space-y-2">
          <Skeleton className="h-28" />
          <Skeleton className="h-24" />
        </div>
      )}
      {cv.isError && <ErrorState error={cv.error} onRetry={() => void cv.refetch()} className="py-4" />}
      {cv.data && <CvForm saved={cv.data.cv} />}
    </section>
  );
}

function CvForm({ saved }: { saved: PutCvBody | null }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const put = usePutCv();
  const [v, setV] = useState<Values>(() => ({
    fullName: saved?.fullName ?? me?.name ?? '',
    phone: saved?.phone ?? '',
    legalStatus: saved?.legalStatus ?? '',
    city: saved?.city ?? cityLabel(t, me?.city),
    skills: saved?.skills ?? '',
  }));
  const [touched, setTouched] = useState<Partial<Record<Checked, boolean>>>({});
  const bad = problems(v);
  const valid = !Object.values(bad).some(Boolean);
  const error = (key: Checked) => (touched[key] && bad[key] ? t(`cv.errors.${key}`) : null);
  const set = (key: keyof Values) => (value: string) => setV((old) => ({ ...old, [key]: value }));
  const blur = (key: Checked) => () => setTouched((old) => ({ ...old, [key]: true }));

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) {
      setTouched({ fullName: true, phone: true, city: true, skills: true });
      return;
    }
    if (put.isPending) return;
    put.mutate(
      { fullName: v.fullName.trim(), phone: v.phone.trim(), legalStatus: v.legalStatus.trim(), city: v.city.trim(), skills: v.skills.trim() },
      { onSuccess: () => toast.show(t('cv.saved')), onError: (err) => toast.error(errorText(err)) },
    );
  };

  /** Opens the print window. The page shows a plain copy of the CV only on paper (see .cv-print in the styles). */
  const print = () => {
    if (!valid) {
      setTouched({ fullName: true, phone: true, city: true, skills: true });
      return;
    }
    // The browser proposes the page title as the file name of the PDF. Only letters, marks and numbers are kept, so a name can
    // never add a slash, a dot, a quote or a tag to it. Marks (\p{M}) stay on purpose: Bangla vowel signs and accents written
    // as a separate mark are part of the name, and dropping them would turn "রফি" into "রফ_".
    const before = document.title;
    const safeName = v.fullName
      .trim()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '_')
      .replace(/^_+|_+$/g, '');
    document.title = safeName ? `Curriculo_${safeName}` : 'Curriculo';
    window.addEventListener('afterprint', () => (document.title = before), { once: true });
    toast.show(t('cv.downloadHint'));
    window.print();
  };

  return (
    <>
      <form onSubmit={save} noValidate className="space-y-3">
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('cv.fields.fullName')} tight error={error('fullName')}>
              {(p) => <input {...p} value={v.fullName} maxLength={60} autoComplete="name" onChange={(e) => set('fullName')(e.target.value)} onBlur={blur('fullName')} placeholder={t('cv.placeholders.fullName')} className={CV_FIELD} />}
            </Field>
            <Field label={t('cv.fields.phone')} tight error={error('phone')}>
              {(p) => <input {...p} type="tel" inputMode="tel" value={v.phone} maxLength={20} autoComplete="tel" onChange={(e) => set('phone')(e.target.value)} onBlur={blur('phone')} placeholder={t('cv.placeholders.phone')} className={CV_FIELD} />}
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('cv.fields.legalStatus')} tight>
              {(p) => <input {...p} value={v.legalStatus} maxLength={60} autoComplete="off" onChange={(e) => set('legalStatus')(e.target.value)} placeholder={t('cv.placeholders.legalStatus')} className={CV_FIELD} />}
            </Field>
            <Field label={t('cv.fields.city')} tight error={error('city')}>
              {(p) => <input {...p} value={v.city} maxLength={60} autoComplete="address-level2" onChange={(e) => set('city')(e.target.value)} onBlur={blur('city')} placeholder={t('cv.placeholders.city')} className={CV_FIELD} />}
            </Field>
          </div>
          <Field label={t('cv.fields.skills')} tight error={error('skills')}>
            {(p) => <input {...p} value={v.skills} maxLength={200} autoComplete="off" onChange={(e) => set('skills')(e.target.value)} onBlur={blur('skills')} placeholder={t('cv.placeholders.skills')} className={CV_FIELD} />}
          </Field>
        </div>

        <Preview v={v} />

        <p className="flex gap-1.5 text-[11px] leading-snug text-slate-600">
          <Fa name="lock" className="mt-0.5 flex-none text-slate-500" />
          <span>{t('cv.privacy')}</span>
        </p>

        <div className="space-y-2">
          <button
            type="submit"
            disabled={put.isPending}
            aria-busy={put.isPending || undefined}
            className="w-full rounded-xl bg-ptGreen-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-ptGreen-700 disabled:opacity-60"
          >
            {t('cv.save')}
          </button>
          <button
            type="button"
            onClick={print}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-ptGreen-600 bg-white py-2.5 text-xs font-bold text-ptGreen-700 transition hover:bg-emerald-50"
          >
            <Fa name="file-pdf" />
            {t('cv.download')}
          </button>
        </div>
      </form>
      <PrintCopy v={v} />
    </>
  );
}

/** The live card of the design. It shows the CV the way a Portuguese employer will read it. */
function Preview({ v }: { v: Values }) {
  const { t } = useTranslation();
  const place = [v.city.trim() && `📍 ${v.city.trim()}`, v.phone.trim() && `📞 ${v.phone.trim()}`].filter(Boolean).join(' • ');
  const empty = !v.fullName.trim() && !place && !v.legalStatus.trim() && !v.skills.trim();
  return (
    <div className="space-y-1.5 rounded-2xl border-2 border-dashed border-ptGreen-600/40 bg-slate-50 p-3.5 text-xs" aria-live="polite">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-ptGreen-700">
          <span aria-hidden="true">🇵🇹 </span>
          {t('cv.preview.title')}
        </span>
        <span className="shrink-0 text-[10px] font-bold text-slate-500">{t('cv.preview.tag')}</span>
      </div>
      {empty ? (
        <p className="text-[11px] text-slate-500">{t('cv.preview.empty')}</p>
      ) : (
        <>
          <h4 className="break-words text-sm font-extrabold text-slate-900">{v.fullName.trim()}</h4>
          {place && <p className="break-words text-[11px] text-slate-600">{place}</p>}
          {v.legalStatus.trim() && (
            <p className="break-words text-[11px] font-bold text-ptGreen-700">
              <span aria-hidden="true">✓ </span>
              {PT.legal}: {v.legalStatus.trim()}
            </p>
          )}
          {v.skills.trim() && (
            <p className="break-words pt-1 text-[11px] text-slate-700">
              <strong>{PT.skills}:</strong> {v.skills.trim()}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A plain black-and-white copy for paper. It lives outside the app (directly in the page body) and is hidden on screen;
 * the print styles hide the app and show only this. React writes every value as text, so nothing typed can run as code.
 */
function PrintCopy({ v }: { v: Values }) {
  const row = (label: string, value: string) =>
    value.trim() ? (
      <p style={{ margin: '0 0 8pt' }}>
        <strong>{label}:</strong> {value.trim()}
      </p>
    ) : null;
  return createPortal(
    <div className="cv-print" aria-hidden="true" style={{ fontFamily: 'Arial, Helvetica, sans-serif', lineHeight: 1.4 }}>
      <p style={{ margin: '0 0 4pt', fontSize: '10pt', letterSpacing: '1pt', textTransform: 'uppercase', color: '#444' }}>{PT.title}</p>
      <h1 style={{ margin: '0 0 12pt', fontSize: '22pt' }}>{v.fullName.trim()}</h1>
      <hr style={{ margin: '0 0 12pt', border: 0, borderTop: '1pt solid #000' }} />
      {row(PT.contact, v.phone)}
      {row(PT.city, v.city)}
      {row(PT.legal, v.legalStatus)}
      {row(PT.skills, v.skills)}
    </div>,
    document.body,
  );
}
