import type { CompanyRequest, MyCompany, SharedBundle, SharedDocument } from '@banglarmokh/contracts';
import { BadgeCheck, Eye, FileText, Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useMyCompany } from '@/lib/api/hooks/jobs';
import { useAskedPapers, useSharedPapers, useTrustFeatures, useViewShared, useWithdrawAsk } from '@/lib/api/hooks/trust';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';
import { fullDate } from '@/lib/work';
import { StatusChip, TrustCard, type Tone } from './TrustCard';

const DOC_TONE: Record<SharedDocument['status'], Tone> = { added: 'plain', checked: 'good', rejected: 'bad', expired: 'bad' };
const ASK_TONE: Record<CompanyRequest['status'], Tone> = { pending: 'wait', allowed: 'good', declined: 'bad', withdrawn: 'plain' };

/** The marked copy that is on the screen now. The address of the picture lives only in memory and is given back when the sheet closes. */
interface Look {
  url: string;
  title: string;
  alt: string;
}

/**
 * "Papers workers allowed" (/company/papers): what a worker said yes to, and the requests the company sent. A paper is never a download:
 * the company looks at a copy with its own name and the date on it, and every look is written in the list that the worker can read.
 */
export function CompanyPapers() {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const mine = useMyCompany();
  const on = features.privateDocuments;

  return (
    <Screen className="bg-page">
      <TopBar title={t('companyTrust.papers.title')} fallback={paths.company} />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-4">
        {features.loading && <Loading />}
        {features.error !== null && !features.ready && <ErrorState error={features.error} onRetry={features.refetch} />}
        {features.ready && !on && <EmptyState title={t('companyTrust.papers.closed')} body={t('companyTrust.papers.closedBody')} className="py-16" />}
        {features.ready && on && mine.isPending && <Loading />}
        {features.ready && on && mine.isError && <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />}
        {features.ready && on && mine.data && mine.data.company === null && (
          <EmptyState
            body={t('companyTrust.checks.needCompany')}
            className="py-16"
            action={
              <ButtonLink to={paths.company} size="lg">
                {t('companyTrust.checks.openCompany')}
              </ButtonLink>
            }
          />
        )}
        {features.ready && on && mine.data?.company && <PapersBody company={mine.data.company} checksOn={features.companyChecks} />}
      </main>
    </Screen>
  );
}

function PapersBody({ company, checksOn }: { company: MyCompany; checksOn: boolean }) {
  const { t } = useTranslation();
  const shared = useSharedPapers(true);
  const asked = useAskedPapers(true);
  const view = useViewShared();
  const [look, setLook] = useState<Look | null>(null);
  // The address of the picture is kept in a ref as well, so it is always given back: when the sheet closes and when the screen is left.
  const address = useRef<string | null>(null);
  const release = () => {
    if (address.current) URL.revokeObjectURL(address.current);
    address.current = null;
  };
  useEffect(() => release, []);

  /** One look = one tap. It is never started by the screen itself, so a look is written down exactly once. */
  const open = (bundle: SharedBundle, item: SharedDocument) => {
    if (view.isPending) return;
    const paper = t(`papers.kind.${item.kind}`);
    view.mutate(item.shareId, {
      onSuccess: (blob) => {
        release();
        address.current = URL.createObjectURL(blob);
        setLook({ url: address.current, title: paper, alt: t('companyTrust.papers.viewAlt', { paper, worker: bundle.worker.name }) });
      },
      onError: (e) => toast.error(errorText(e)),
    });
  };
  const close = () => {
    release();
    setLook(null);
  };

  return (
    <>
      <div className="flex gap-3 rounded-2xl bg-brand-tint p-3.5">
        <Lock size={22} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-ptGreen-600" />
        <p className="m-0 min-w-0 text-sm font-extrabold leading-[21px] text-ink">{t('companyTrust.papers.lead')}</p>
      </div>

      {!company.verified && (
        <div className="flex flex-col items-start gap-2">
          <Note icon="triangle-exclamation">{t('companyTrust.papers.notVerified')}</Note>
          {checksOn && (
            <ButtonLink to={paths.companyChecks} variant="soft" size="md">
              {t('companyTrust.papers.openChecks')}
            </ButtonLink>
          )}
        </div>
      )}

      {shared.isPending && <Loading className="py-6" />}
      {shared.isError && <ErrorState error={shared.error} onRetry={() => void shared.refetch()} />}
      {shared.isSuccess && shared.data.items.length === 0 && company.verified && <p className="m-0 text-sm font-semibold text-muted-2">{t('companyTrust.papers.empty')}</p>}
      {shared.isSuccess && shared.data.items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {shared.data.items.map((bundle) => (
            <li key={bundle.requestId}>
              <BundleCard bundle={bundle} opening={view.isPending ? (view.variables ?? null) : null} onLook={open} />
            </li>
          ))}
        </ul>
      )}

      <AskedSection query={asked} />

      <Sheet open={look !== null} onClose={close} title={look?.title ?? t('companyTrust.papers.title')}>
        {look && (
          <div className="flex flex-col gap-3">
            <img
              src={look.url}
              alt={look.alt}
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              className="w-full select-none rounded-xl border border-line bg-field"
            />
            <p className="m-0 text-[13px] leading-[19px] text-muted">{t('companyTrust.papers.viewNote')}</p>
          </div>
        )}
      </Sheet>
    </>
  );
}

/* ---------- what one worker allowed ---------- */

function BundleCard({ bundle, opening, onLook }: { bundle: SharedBundle; opening: string | null; onLook: (bundle: SharedBundle, item: SharedDocument) => void }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-label={bundle.worker.name} className="flex flex-col gap-3 rounded-2xl bg-white p-3.5 shadow-sm">
      <header className="flex items-center gap-3">
        <Avatar user={bundle.worker} size={44} />
        <div className="min-w-0">
          <h2 className="m-0 truncate text-base font-extrabold leading-snug text-ink">{bundle.worker.name}</h2>
          <p className="m-0 truncate text-[13px] text-muted">{t('companyTrust.papers.forJob', { title: bundle.job.title })}</p>
          <p className="m-0 text-xs font-bold text-muted-2">{t('companyTrust.papers.until', { date: fullDate(bundle.expiresAt, i18n.language) })}</p>
        </div>
      </header>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {bundle.items.map((item) => (
          <li key={item.shareId}>
            <SharedPaper bundle={bundle} item={item} opening={opening === item.shareId} onLook={onLook} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SharedPaper({ bundle, item, opening, onLook }: { bundle: SharedBundle; item: SharedDocument; opening: boolean; onLook: (bundle: SharedBundle, item: SharedDocument) => void }) {
  const { t, i18n } = useTranslation();
  const paper = t(`papers.kind.${item.kind}`);
  const status = t(`companyTrust.papers.status.${item.status}`);
  return (
    <TrustCard icon={<FileText size={22} aria-hidden="true" />} title={paper} chip={<StatusChip tone={DOC_TONE[item.status]}>{status}</StatusChip>} className="border border-line shadow-none">
      {item.last3 && (
        <>
          <p className="m-0 text-sm font-bold text-ink">{t('papers.lastDigits', { digits: item.last3 })}</p>
          <p className="m-0 text-xs font-semibold text-muted-2">{item.numberShown ? t('companyTrust.papers.numberShown') : t('companyTrust.papers.numberHidden')}</p>
        </>
      )}
      {item.checkedAt && (
        <p className="m-0 flex items-center gap-1.5 text-[13px] font-bold text-ptGreen-700">
          <BadgeCheck size={16} strokeWidth={2.4} aria-hidden="true" />
          {t('papers.checkedOn', { date: fullDate(item.checkedAt, i18n.language) })}
        </p>
      )}
      {item.validUntil && <p className="m-0 text-[13px] font-semibold text-muted">{t('papers.endsOn', { date: fullDate(item.validUntil, i18n.language) })}</p>}
      {item.canView ? (
        <Button
          variant="soft"
          size="md"
          full
          icon={<Eye size={18} aria-hidden="true" />}
          loading={opening}
          aria-label={`${t('companyTrust.papers.lookAt', { paper })} – ${bundle.worker.name}`}
          onClick={() => onLook(bundle, item)}
        >
          {t('companyTrust.papers.lookAt', { paper })}
        </Button>
      ) : (
        <p className="m-0 text-[13px] font-semibold text-muted-2">{t('companyTrust.papers.noCopy')}</p>
      )}
    </TrustCard>
  );
}

/* ---------- the requests the company sent ---------- */

function AskedSection({ query }: { query: ReturnType<typeof useAskedPapers> }) {
  const { t, i18n } = useTranslation();
  const withdraw = useWithdrawAsk();
  const [taking, setTaking] = useState<CompanyRequest | null>(null);

  return (
    <section aria-label={t('companyTrust.papers.askedTitle')} className="flex flex-col gap-2.5">
      <h2 className="m-0 text-base font-extrabold leading-snug text-ink">{t('companyTrust.papers.askedTitle')}</h2>
      {query.isPending && <Loading className="py-4" />}
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {query.isSuccess && query.data.items.length === 0 && <p className="m-0 text-sm font-semibold text-muted-2">{t('companyTrust.papers.askedEmpty')}</p>}
      {query.isSuccess && query.data.items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {query.data.items.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 rounded-2xl bg-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="m-0 truncate text-[15px] font-extrabold text-ink">{r.worker.name}</h3>
                  <p className="m-0 truncate text-[13px] text-muted">{t('companyTrust.papers.forJob', { title: r.job.title })}</p>
                </div>
                <StatusChip tone={ASK_TONE[r.status]} className="flex-none">
                  {t(`companyTrust.papers.askedStatus.${r.status}`)}
                </StatusChip>
              </div>
              <p className="m-0 text-[13px] font-semibold text-ink">{t('companyTrust.papers.askedFor', { papers: r.kinds.map((k) => t(`papers.kindShort.${k}`)).join(', ') })}</p>
              <p className="m-0 text-xs font-semibold text-muted-2">{t('papers.requests.askedOn', { date: fullDate(r.createdAt, i18n.language) })}</p>
              {r.status === 'pending' && (
                <Button variant="ghost" size="sm" className="-ml-3 self-start" aria-label={`${t('companyTrust.papers.takeBack')} – ${r.worker.name}`} onClick={() => setTaking(r)}>
                  {t('companyTrust.papers.takeBack')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmSheet
        open={taking !== null}
        onClose={() => setTaking(null)}
        title={t('companyTrust.papers.takeBackTitle')}
        body={t('companyTrust.papers.takeBackBody')}
        confirm={t('companyTrust.papers.takeBack')}
        busy={withdraw.isPending}
        onConfirm={() => {
          if (!taking) return;
          withdraw.mutate(taking.id, {
            onSuccess: () => {
              setTaking(null);
              toast.show(t('companyTrust.papers.takenBack'));
            },
            onError: (e) => {
              setTaking(null);
              toast.error(errorText(e));
            },
          });
        }}
      />
    </section>
  );
}
