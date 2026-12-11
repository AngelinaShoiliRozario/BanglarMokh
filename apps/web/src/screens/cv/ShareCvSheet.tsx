import type { CreatedCvLink, CvLang } from '@banglarmokh/contracts';
import { cvLinkDays } from '@banglarmokh/contracts/constants';
import { Copy, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { QrCode } from '@/components/ui/QrCode';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useCreateCvLink } from '@/lib/api/hooks/profile';
import { errorText } from '@/lib/error-text';
import i18n from '@/i18n';
import { cvLinkAddress, fullDate } from '@/lib/work';

interface ShareCvSheetProps {
  open: boolean;
  onClose: () => void;
  lang: CvLang;
  showPhoto: boolean;
  showTick: boolean;
  /** The number typed on the CV page, or null when it stays hidden. */
  phone: string | null;
}

/**
 * "Share a private link". Step 1: how long it should work and what it shows. Step 2: the link, once. The secret part of the
 * address exists only in this window (and in what the person copies or sends): the server keeps only a hash, so even we
 * cannot show the address again. To share again the person makes a new link.
 */
export function ShareCvSheet(props: ShareCvSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={props.open} onClose={props.onClose} title={t('work.share.title')}>
      <ShareBody {...props} />
    </Sheet>
  );
}

function ShareBody({ onClose, lang, showPhoto, showTick, phone }: ShareCvSheetProps) {
  const { t, i18n: app } = useTranslation();
  const create = useCreateCvLink();
  const [days, setDays] = useState<(typeof cvLinkDays)[number]>(7);
  const [made, setMade] = useState<CreatedCvLink | null>(null);

  const make = () => {
    if (create.isPending) return;
    create.mutate(
      { lang, days, showPhoto, showTick, phone },
      { onSuccess: setMade, onError: (e) => toast.error(errorText(e)) },
    );
  };

  const address = made ? cvLinkAddress(window.location.origin, made.token) : '';
  // The message is written in the language of the CV: the person who reads it reads that language.
  const message = made ? i18n.getFixedT(lang)('work.share.whatsappText', { link: address }) : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast.show(t('work.share.copied'));
    } catch {
      toast.error(t('common.errors.generic'));
    }
  };

  const shows = [t('work.share.showsBasic'), showPhoto ? t('work.share.showsPhoto') : '', showTick ? t('work.share.showsTick') : '', phone ? t('work.share.showsPhone') : ''].filter(Boolean);

  if (made) {
    return (
      <div className="flex flex-col gap-4">
        <div className="pr-12">
          <h2 className="m-0 text-[21px] font-extrabold leading-snug text-ink" aria-hidden="true">
            {t('work.share.ready')}
          </h2>
          <p className="m-0 mt-1 text-[13px] font-semibold text-ptGreen-700">{t('work.share.until', { date: fullDate(made.link.expiresAt, app.language) })}</p>
        </div>
        <input
          readOnly
          aria-label={t('work.share.ready')}
          value={address}
          onFocus={(e) => e.currentTarget.select()}
          className="h-12 w-full rounded-xl border border-line-2 bg-field px-3.5 text-[13px] font-semibold text-ink outline-none focus:border-brand"
        />
        <div className="flex gap-2.5">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-ptGreen-600 px-3 text-sm font-extrabold text-white transition hover:bg-ptGreen-700"
          >
            <MessageCircle size={18} aria-hidden="true" />
            {t('work.share.whatsapp')}
          </a>
          <Button variant="soft" className="h-12 flex-1" icon={<Copy size={18} aria-hidden="true" />} onClick={() => void copy()}>
            {t('work.share.copy')}
          </Button>
        </div>
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-field p-4">
          <span className="text-sm font-bold text-ink">{t('work.share.qr')}</span>
          <QrCode value={address} label={t('work.share.qrLabel')} size={168} className="rounded-lg border border-line" />
        </div>
        <p className="m-0 rounded-2xl bg-amber-50 p-3 text-[13px] font-semibold leading-[19px] text-amber-900">{t('work.share.readyNote')}</p>
        <p className="m-0 text-xs leading-[18px] text-muted-2">{t('work.share.stopNote')}</p>
        <Button variant="soft" size="lg" full onClick={onClose}>
          {t('work.share.done')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="pr-12">
        <h2 className="m-0 text-[21px] font-extrabold leading-snug text-ink" aria-hidden="true">
          {t('work.share.title')}
        </h2>
        <p className="m-0 mt-1 text-sm leading-[21px] text-muted">{t('work.share.intro')}</p>
      </div>
      <div role="group" aria-label={t('work.share.days')}>
        <div className="mb-2 text-xs font-bold text-muted">{t('work.share.days')}</div>
        <div className="flex gap-2">
          {cvLinkDays.map((d) => (
            <Chip key={d} selected={days === d} onSelect={() => setDays(d)} className="flex-1">
              {t(`work.share.d${d}`)}
            </Chip>
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-field p-3.5">
        <div className="mb-1.5 text-xs font-bold text-muted">{t('work.share.shows')}</div>
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-sm leading-[21px] text-ink">
          {shows.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <Button size="lg" full loading={create.isPending} onClick={make}>
        {t('work.share.make')}
      </Button>
    </div>
  );
}
