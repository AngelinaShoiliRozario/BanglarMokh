import type { CvDocument } from '@banglarmokh/contracts';
import { Download } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api/http';
import { usePublicCv } from '@/lib/api/hooks/profile';
import { useNoIndex } from '@/lib/no-index';
import { printCv } from '@/lib/print-cv';
import { CvPaper } from './CvPaper';

/**
 * The page a private CV link opens (/c/:token). It works without login, because an employer may not have the app.
 * A wrong, old or stopped link looks exactly the same as one that never existed ("This link does not work any more"),
 * so nobody can learn which links are real. The address is never written to a log by the app, and the page asks
 * search engines to keep away.
 */
export function PublicCv() {
  const { t } = useTranslation();
  const { token } = useParams();
  const cv = usePublicCv(token);
  useNoIndex(t('work.publicCv.title'));

  const gone = cv.error instanceof ApiError && cv.error.status === 404;

  return (
    <Screen className="bg-page">
      <header className="flex flex-none items-center gap-2.5 px-4 pb-1 pt-4">
        <Logo height={32} />
        <span className="text-base font-extrabold text-ink">{brand.name}</span>
      </header>
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-3">
        {cv.isPending && <Loading className="py-16" />}
        {gone && <Gone title={t('work.publicCv.gone')} body={t('work.publicCv.goneBody')} />}
        {cv.isError && !gone && <ErrorState error={cv.error} onRetry={() => void cv.refetch()} />}
        {cv.data && <SharedPaper doc={cv.data} />}
      </main>
    </Screen>
  );
}

/** The paper, a button that saves it as a PDF on the phone, and the plain copy that only the print window shows. */
function SharedPaper({ doc }: { doc: CvDocument }) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        <h1 className="m-0 text-[19px] font-extrabold leading-snug text-ink">{t('work.publicCv.from', { name: doc.name })}</h1>
        <p className="m-0 mt-1 text-[13px] font-semibold leading-[19px] text-amber-900">{t('work.publicCv.private')}</p>
      </div>
      <CvPaper doc={doc} className="rounded-xl border border-line shadow-pop" />
      <Button
        size="lg"
        full
        icon={<Download size={20} aria-hidden="true" />}
        onClick={() => {
          toast.show(t('work.cv.downloadHint'));
          window.setTimeout(() => printCv(doc.name, doc.lang), 50);
        }}
      >
        {t('work.publicCv.download')}
      </Button>
      {createPortal(<div className="cv-print"><CvPaper doc={doc} /></div>, document.body)}
    </>
  );
}

/** The card for a link or a code that does not work. One text for every reason, on purpose. */
export function Gone({ title, body }: { title: string; body: string }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mt-8 flex flex-col items-center gap-3 rounded-2xl bg-white px-6 py-10 text-center">
      <h1 className="m-0 text-[21px] font-extrabold leading-snug text-ink">{title}</h1>
      <p className="m-0 text-sm leading-[21px] text-muted">{body}</p>
      <ButtonLink to="/" variant="soft" size="lg">
        {t('shell.notFound.home')}
      </ButtonLink>
    </div>
  );
}
