import { contactPhoneSchema, type CvDocument, type CvLang, type CvLink } from '@banglarmokh/contracts';
import { cvLangs } from '@banglarmokh/contracts/constants';
import { Download, Link2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Segmented } from '@/components/ui/Chip';
import { ErrorState, Loading } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useCvDocument, useCvLinks, useResetTrustCode, useStopCvLink } from '@/lib/api/hooks/profile';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';
import { printCv } from '@/lib/print-cv';
import { fullDate } from '@/lib/work';
import { CvPaper } from './CvPaper';
import { ShareCvSheet } from './ShareCvSheet';

const BOX = 'h-12 w-full rounded-xl border border-line-2 bg-white px-3.5 text-sm font-semibold outline-none focus:border-brand';

/**
 * My CV (/cv). The CV is made from the profile: nothing is typed here except, if the person wants, one phone number for
 * employers. The person picks the language, what to show (photo, checks, phone), then downloads a PDF or shares a private link.
 */
export function CvPage() {
  const { t } = useTranslation();
  const [lang, setLang] = useState<CvLang>('pt');
  const [photo, setPhoto] = useState(false);
  const [tick, setTick] = useState(true);
  const [showPhone, setShowPhone] = useState(false);
  const [phone, setPhone] = useState('');
  const [sharing, setSharing] = useState(false);
  const doc = useCvDocument(lang, photo, tick);

  // The phone is typed here only. It is never saved on the person's account: it goes into one link, or onto one printed page.
  const phoneOk = contactPhoneSchema.safeParse(phone).success;
  const shownPhone = showPhone && phoneOk ? phone.trim() : null;
  const paper = useMemo<CvDocument | null>(() => (doc.data ? { ...doc.data, phone: shownPhone } : null), [doc.data, shownPhone]);
  const blocked = showPhone && !phoneOk;
  const nearlyEmpty = !!doc.data && !doc.data.trade && doc.data.skills.length === 0 && doc.data.history.length === 0 && doc.data.training.length === 0 && doc.data.languages.length === 0;

  const download = () => {
    if (!paper || blocked) return;
    toast.show(t('work.cv.downloadHint'));
    // The browser's own print window opens. "Save as PDF" is made on the phone, so no paper is sent to a server.
    window.setTimeout(() => printCv(paper.name, lang), 50);
  };

  return (
    <Screen className="bg-page">
      <TopBar title={t('work.cv.title')} fallback="/profile" />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8 pt-3">
        <p className="m-0 text-sm leading-[21px] text-muted">{t('work.cv.intro')}</p>

        <section className="flex flex-col gap-3.5 rounded-2xl bg-white p-3.5">
          <div>
            <div className="mb-1 text-xs font-bold text-muted">{t('work.cv.languageLabel')}</div>
            <Segmented
              label={t('work.cv.languageLabel')}
              value={lang}
              onChange={setLang}
              options={cvLangs.map((l) => ({ id: l, label: t(`work.cv.langs.${l}`) }))}
            />
            <p className="m-0 mt-1.5 text-xs text-muted-2">{t('work.cv.languageHint')}</p>
          </div>

          <Toggle label={t('work.cv.showPhoto')} checked={photo} onChange={setPhoto} />
          {photo && doc.data && doc.data.photoUrl === null && <p className="m-0 -mt-1.5 text-xs font-semibold text-amber-800">{t('work.cv.noPhoto')}</p>}
          <Toggle label={t('work.cv.showTick')} checked={tick} onChange={setTick} />
          <Toggle label={t('work.cv.showPhone')} checked={showPhone} onChange={setShowPhone} />
          {showPhone && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cv-phone" className="text-xs font-bold text-muted">
                {t('work.cv.phone')}
              </label>
              <input
                id="cv-phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                maxLength={20}
                value={phone}
                placeholder="+351 912 345 678"
                aria-invalid={phone !== '' && !phoneOk ? true : undefined}
                onChange={(e) => setPhone(e.target.value)}
                className={BOX}
              />
              <p className={phone !== '' && !phoneOk ? 'm-0 text-xs font-semibold text-ptRed-600' : 'm-0 text-xs text-muted-2'} role={phone !== '' && !phoneOk ? 'alert' : undefined}>
                {phone !== '' && !phoneOk ? t('work.cv.phoneError') : t('work.cv.phoneNote')}
              </p>
            </div>
          )}
        </section>

        {nearlyEmpty && (
          <section className="flex flex-col gap-2 rounded-2xl bg-note p-3.5">
            <h2 className="m-0 text-[15px] font-extrabold text-note-ink">{t('work.cv.emptyTitle')}</h2>
            <p className="m-0 text-sm leading-[21px] text-note-ink">{t('work.cv.emptyBody')}</p>
            <ButtonLink to={paths.editProfile} variant="light" size="sm" className="self-start">
              {t('work.cv.editProfile')}
            </ButtonLink>
          </section>
        )}

        <section aria-label={t('work.cv.previewLabel')}>
          <h2 className="m-0 mb-2 text-sm font-extrabold text-ink">{t('work.cv.preview')}</h2>
          {doc.isPending && <Loading className="py-10" />}
          {doc.isError && <ErrorState error={doc.error} onRetry={() => void doc.refetch()} />}
          {paper && <CvPaper doc={paper} className="rounded-xl border border-line shadow-pop" />}
        </section>

        <div className="flex flex-col gap-2.5">
          <Button size="lg" full disabled={!paper || blocked} icon={<Link2 size={20} aria-hidden="true" />} onClick={() => setSharing(true)}>
            {t('work.cv.share')}
          </Button>
          <Button variant="soft" size="lg" full disabled={!paper || blocked} icon={<Download size={20} aria-hidden="true" />} onClick={download}>
            {t('work.cv.download')}
          </Button>
        </div>

        <Links />
        {doc.data?.trustCode && <QrCard />}
      </main>

      {sharing && <ShareCvSheet open onClose={() => setSharing(false)} lang={lang} showPhoto={photo} showTick={tick} phone={shownPhone} />}

      {/* What the printer sees. It is not drawn on the screen (see .cv-print in the style sheet). */}
      {paper && createPortal(<div className="cv-print"><CvPaper doc={paper} /></div>, document.body)}
    </Screen>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <span className="min-w-0 text-sm font-bold text-ink">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/* ---------- the links the person shared ---------- */

function Links() {
  const { t, i18n } = useTranslation();
  const links = useCvLinks();
  const stop = useStopCvLink();
  const [asking, setAsking] = useState<CvLink | null>(null);
  const items = links.data?.items ?? [];

  return (
    <section aria-label={t('work.cv.links.title')} className="flex flex-col gap-2.5">
      <h2 className="m-0 text-sm font-extrabold text-ink">{t('work.cv.links.title')}</h2>
      {links.isPending && <Loading className="py-4" />}
      {links.isError && <ErrorState error={links.error} onRetry={() => void links.refetch()} />}
      {links.isSuccess && items.length === 0 && <p className="m-0 text-sm text-muted">{t('work.cv.links.none')}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((l) => {
          const over = new Date(l.expiresAt).getTime() <= Date.now();
          const langName = t(`work.cv.langs.${l.lang}`);
          return (
            <li key={l.id} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
              <div className="min-w-0 flex-1">
                <p className="m-0 text-sm font-extrabold text-ink">{langName}</p>
                <p className="m-0 text-xs leading-[18px] text-muted">
                  {t('work.cv.links.opened', { count: l.opens })} · {l.active ? t('work.cv.links.until', { date: fullDate(l.expiresAt, i18n.language) }) : over ? t('work.cv.links.expired') : t('work.cv.links.ended')}
                </p>
              </div>
              {l.active && (
                <Button variant="soft" size="sm" aria-label={t('work.cv.links.stopLabel', { lang: langName })} onClick={() => setAsking(l)}>
                  {t('work.cv.links.stop')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmSheet
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={t('work.cv.links.stopTitle')}
        body={t('work.cv.links.stopBody')}
        confirm={t('work.cv.links.stopYes')}
        danger
        busy={stop.isPending}
        onConfirm={() => {
          if (!asking) return;
          stop.mutate(asking.id, {
            onSuccess: () => {
              setAsking(null);
              toast.show(t('work.cv.links.stopped'));
            },
            onError: (e) => {
              setAsking(null);
              toast.error(errorText(e));
            },
          });
        }}
      />
    </section>
  );
}

/* ---------- the QR code on the paper ---------- */

/**
 * The QR on the paper opens a page with the name and the checks only. If a printed CV reached the wrong hands, "Make a new QR code"
 * kills the old code at once (the server keeps one code per person). It is shown only while the paper has a QR code.
 */
function QrCard() {
  const { t } = useTranslation();
  const reset = useResetTrustCode();
  const [asking, setAsking] = useState(false);

  return (
    <section aria-label={t('work.cv.qr.title')} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-3.5">
      <h2 className="m-0 text-sm font-extrabold text-ink">{t('work.cv.qr.title')}</h2>
      <p className="m-0 text-xs leading-[18px] text-muted">{t('work.cv.qr.body')}</p>
      <Button variant="soft" size="sm" className="self-start" onClick={() => setAsking(true)}>
        {t('work.cv.qr.reset')}
      </Button>
      <ConfirmSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={t('work.cv.qr.resetTitle')}
        body={t('work.cv.qr.resetBody')}
        confirm={t('work.cv.qr.resetYes')}
        danger
        busy={reset.isPending}
        onConfirm={() =>
          reset.mutate(undefined, {
            onSuccess: () => {
              setAsking(false);
              toast.show(t('work.cv.qr.done'));
            },
            onError: (e) => {
              setAsking(false);
              toast.error(errorText(e));
            },
          })
        }
      />
    </section>
  );
}
