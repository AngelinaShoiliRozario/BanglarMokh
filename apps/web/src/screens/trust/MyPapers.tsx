import type { DocumentKind, DocumentRequest, VaultDocument } from '@banglarmokh/contracts';
import { isValidPtNiss, isValidPtTaxId } from '@banglarmokh/contracts/constants';
import type { TFunction } from 'i18next';
import { BadgeCheck, FileText, Lock, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Field, FIELD } from '@/components/market/Field';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import {
  useAddDocument,
  useAllowRequest,
  useDeclineRequest,
  useDocumentRequests,
  useDocuments,
  useMyVerification,
  useRemoveDocument,
  useRenewDocument,
  useStopRequest,
  useTrustFeatures,
  useUploadPrivateFile,
} from '@/lib/api/hooks/trust';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clockTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { daysUntil, ENDS_SOON_DAYS, NUMBER_ONLY, PAPER_ORDER, REPLACEABLE, WORK_PAPERS } from '@/lib/trust';
import { fullDate, todayDay } from '@/lib/work';
import { PhotoPicker } from './PhotoPicker';
import { ProgressBar, StatusChip, TrustCard, type Tone } from './TrustCard';

const DOC_TONE: Record<VaultDocument['status'], Tone> = { added: 'plain', checked: 'good', rejected: 'bad', expired: 'bad' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A paper counts as "in the box" when it has a photo or a saved number. Only such a paper can be shown to a company. */
const inBox = (d: VaultDocument) => d.hasFile || d.last3 !== null;

/**
 * "My papers" (/profile/documents): the locked box. Only the owner sees it. Companies that ask to see papers show up first,
 * because they wait for an answer. Nothing is shown to anybody unless the person taps "Allow", and it ends by itself.
 */
export function MyPapers() {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const on = features.privateDocuments;
  const docs = useDocuments(on);
  const requests = useDocumentRequests(on);
  const verification = useMyVerification(on && features.verification);
  // Which sheet is open: add a paper, replace one, or remove one.
  const [adding, setAdding] = useState<DocumentKind | null>(null);
  const [renewing, setRenewing] = useState<VaultDocument | null>(null);
  const [removing, setRemoving] = useState<VaultDocument | null>(null);
  const [allowing, setAllowing] = useState<DocumentRequest | null>(null);

  const list = docs.data?.items ?? [];
  const workReadyDone = verification.data?.workReady.status === 'approved';

  return (
    <Screen className="bg-page">
      <TopBar title={t('papers.title')} fallback={paths.myProfile} />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-4">
        {features.loading && <Loading />}
        {features.error !== null && !features.ready && <ErrorState error={features.error} onRetry={features.refetch} />}
        {features.ready && !on && <EmptyState title={t('papers.closed')} body={t('papers.closedBody')} className="py-16" />}
        {features.ready && on && (
          <>
            <div className="flex gap-3 rounded-2xl bg-brand-tint p-3.5">
              <Lock size={22} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-ptGreen-600" />
              <div className="min-w-0">
                <p className="m-0 text-sm font-extrabold leading-[21px] text-ink">{t('papers.lead')}</p>
                <p className="m-0 mt-1 text-[13px] leading-[19px] text-muted">{t('papers.locked')}</p>
              </div>
            </div>

            <RequestsSection query={requests} onAllow={setAllowing} />

            {verification.data && (
              <div className="rounded-2xl bg-white p-3.5 shadow-sm">
                <ProgressBar
                  value={verification.data.workReadyProgress.done}
                  max={verification.data.workReadyProgress.total}
                  label={t('papers.workReady', { done: verification.data.workReadyProgress.done, total: verification.data.workReadyProgress.total })}
                />
                <ButtonLink to={paths.verify} variant="ghost" size="sm" className="mt-2 -ml-3.5">
                  {t('papers.workReadyOpen')}
                </ButtonLink>
              </div>
            )}

            {docs.isPending && <Loading className="py-6" />}
            {docs.isError && <ErrorState error={docs.error} onRetry={() => void docs.refetch()} />}
            {docs.isSuccess && (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {PAPER_ORDER.map((kind) => (
                  <li key={kind}>
                    <PaperCard
                      kind={kind}
                      docs={list.filter((d) => d.kind === kind)}
                      showNeeded={features.verification}
                      onAdd={() => setAdding(kind)}
                      onRenew={setRenewing}
                      onRemove={setRemoving}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>

      <AddPaperSheet kind={adding} onClose={() => setAdding(null)} />
      <RenewSheet doc={renewing} onClose={() => setRenewing(null)} />
      <RemoveSheet doc={removing} workReadyDone={workReadyDone} onClose={() => setRemoving(null)} />
      <AllowSheet
        request={allowing}
        docs={list}
        onClose={() => setAllowing(null)}
        onAddFirst={(kind) => {
          setAllowing(null);
          setAdding(kind);
        }}
      />
    </Screen>
  );
}

/* ---------- one paper of the box ---------- */

interface PaperCardProps {
  kind: DocumentKind;
  docs: VaultDocument[];
  showNeeded: boolean;
  onAdd: () => void;
  onRenew: (doc: VaultDocument) => void;
  onRemove: (doc: VaultDocument) => void;
}

function PaperCard({ kind, docs, showNeeded, onAdd, onRenew, onRemove }: PaperCardProps) {
  const { t } = useTranslation();
  const many = kind === 'training';
  const first = docs[0];
  const needed = showNeeded ? (WORK_PAPERS.includes(kind) ? t('papers.needed') : null) : null;

  return (
    <TrustCard
      icon={<FileText size={22} aria-hidden="true" />}
      title={t(`papers.kind.${kind}`)}
      chip={!many && first ? <StatusChip tone={DOC_TONE[first.status]}>{t(`papers.status.${first.status}`)}</StatusChip> : undefined}
    >
      {needed && <p className="m-0 text-xs font-bold text-ptGreen-700">{needed}</p>}
      {docs.length === 0 && <p className="m-0 text-sm font-semibold text-muted-2">{t('papers.none')}</p>}
      {docs.map((doc) => (
        <PaperLine key={doc.id} doc={doc} showStatus={many} onRenew={onRenew} onRemove={onRemove} />
      ))}
      {(docs.length === 0 || many) && (
        <Button variant={docs.length === 0 ? 'primary' : 'soft'} size="md" full icon={<Plus size={18} aria-hidden="true" />} onClick={onAdd}>
          {docs.length === 0 ? t('papers.add') : t('papers.addAnother')}
        </Button>
      )}
    </TrustCard>
  );
}

function PaperLine({ doc, showStatus, onRenew, onRemove }: { doc: VaultDocument; showStatus: boolean; onRenew: (doc: VaultDocument) => void; onRemove: (doc: VaultDocument) => void }) {
  const { t, i18n } = useTranslation();
  const days = doc.validUntil ? daysUntil(doc.validUntil) : null;
  const soon = days !== null && days >= 0 && days <= ENDS_SOON_DAYS;
  const over = days !== null && days < 0;
  const kind = t(`papers.kind.${doc.kind}`);

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line p-3" aria-label={t('papers.rowLabel', { kind, status: t(`papers.status.${doc.status}`) })} role="group">
      {showStatus && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone={DOC_TONE[doc.status]}>{t(`papers.status.${doc.status}`)}</StatusChip>
          <span className="text-xs font-semibold text-muted-2">{t('papers.addedOn', { date: fullDate(doc.createdAt, i18n.language) })}</span>
        </div>
      )}
      {doc.last3 && <p className="m-0 text-sm font-bold text-ink">{t('papers.lastDigits', { digits: doc.last3 })}</p>}
      {doc.checkedAt && (
        <p className="m-0 flex items-center gap-1.5 text-[13px] font-bold text-ptGreen-700">
          <BadgeCheck size={16} strokeWidth={2.4} aria-hidden="true" />
          {t('papers.checkedOn', { date: fullDate(doc.checkedAt, i18n.language) })}
        </p>
      )}
      {doc.validUntil && !soon && !over && <p className="m-0 text-[13px] font-semibold text-muted">{t('papers.endsOn', { date: fullDate(doc.validUntil, i18n.language) })}</p>}
      {doc.validUntil && over && <p className="m-0 text-[13px] font-bold text-ptRed-600">{t('papers.ranOut', { date: fullDate(doc.validUntil, i18n.language) })}</p>}
      {doc.validUntil && soon && days !== null && (
        <p className="m-0 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[13px] font-bold text-amber-900">
          {t('papers.endsIn', { count: days })} · {fullDate(doc.validUntil, i18n.language)}
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        {REPLACEABLE.includes(doc.kind) && (
          <Button variant={soon || over ? 'primary' : 'soft'} size="sm" icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => onRenew(doc)}>
            {t('papers.renew')}
          </Button>
        )}
        <Button variant="ghost" size="sm" icon={<Trash2 size={16} aria-hidden="true" />} className="text-ptRed-600 hover:bg-ptRed-50" onClick={() => onRemove(doc)}>
          {t('papers.remove')}
        </Button>
      </div>
    </div>
  );
}

/* ---------- add, replace and remove ---------- */

function AddPaperSheet({ kind, onClose }: { kind: DocumentKind | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={kind !== null} onClose={onClose} title={t('papers.addTitle', { kind: t(`papers.kind.${kind ?? 'passport'}`) })}>
      {kind && <AddPaperForm key={kind} kind={kind} onClose={onClose} />}
    </Sheet>
  );
}

function AddPaperForm({ kind, onClose }: { kind: DocumentKind; onClose: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadPrivateFile();
  const add = useAddDocument();
  const onlyNumber = NUMBER_ONLY.includes(kind);
  const [number, setNumber] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [validUntil, setValidUntil] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);

  const errors = {
    number: !onlyNumber ? null : kind === 'nif' ? (isValidPtTaxId(number) ? null : t('papers.errors.nif')) : isValidPtNiss(number) ? null : t('papers.errors.niss'),
    photo: onlyNumber || photo ? null : t('papers.errors.photo'),
    date: kind === 'residence_permit' && !DAY.test(validUntil) ? t('papers.errors.date') : null,
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);
  const busy = sending || add.isPending;

  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || busy) return;
    try {
      setSending(true);
      const fileId = photo ? (await upload.mutateAsync({ purpose: 'vault', file: photo })).id : null;
      await add.mutateAsync({ kind, fileId, number: onlyNumber ? number.replace(/[\s.-]/g, '') : null, validUntil: !onlyNumber && DAY.test(validUntil) ? validUntil : null });
      toast.show(t('papers.saved'));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('papers.addTitle', { kind: t(`papers.kind.${kind}`) })}
      </h2>
      {onlyNumber ? (
        <Field label={kind === 'nif' ? t('papers.numberNif') : t('papers.numberNiss')} hint={t('papers.numberHint')} error={shown('number')}>
          {(p) => <input {...p} inputMode="numeric" value={number} maxLength={16} autoComplete="off" onChange={(e) => setNumber(e.target.value)} className={FIELD} />}
        </Field>
      ) : (
        <>
          <PhotoPicker label={t('papers.photo')} hint={t('papers.photoHint')} value={photo} onChange={setPhoto} error={shown('photo')} disabled={busy} />
          <Field label={kind === 'residence_permit' ? t('papers.validUntil') : t('papers.validUntilOptional')} hint={kind === 'residence_permit' ? t('papers.validUntilHint') : undefined} error={shown('date')}>
            {(p) => <input {...p} type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={FIELD} />}
          </Field>
        </>
      )}
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('papers.locked')}</p>
      <Button type="submit" size="lg" full loading={busy}>
        {sending ? t('papers.uploading') : t('papers.save')}
      </Button>
    </form>
  );
}

function RenewSheet({ doc, onClose }: { doc: VaultDocument | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={doc !== null} onClose={onClose} title={t('papers.renewTitle', { kind: t(`papers.kind.${doc?.kind ?? 'passport'}`) })}>
      {doc && <RenewForm key={doc.id} doc={doc} onClose={onClose} />}
    </Sheet>
  );
}

function RenewForm({ doc, onClose }: { doc: VaultDocument; onClose: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadPrivateFile();
  const renew = useRenewDocument();
  const [photo, setPhoto] = useState<File | null>(null);
  const [validUntil, setValidUntil] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const today = todayDay();

  const errors = {
    photo: photo ? null : t('papers.errors.photo'),
    date: !DAY.test(validUntil) ? t('papers.errors.date') : validUntil < today ? t('papers.errors.dateRenew') : null,
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);
  const busy = sending || renew.isPending;

  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || busy || !photo) return;
    try {
      setSending(true);
      const file = await upload.mutateAsync({ purpose: 'vault', file: photo });
      await renew.mutateAsync({ id: doc.id, body: { fileId: file.id, validUntil } });
      toast.show(t('papers.renewed'));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('papers.renewTitle', { kind: t(`papers.kind.${doc.kind}`) })}
      </h2>
      <p className="m-0 text-sm leading-[21px] text-muted">{t('papers.renewBody')}</p>
      <PhotoPicker label={t('papers.photo')} hint={t('papers.photoHint')} value={photo} onChange={setPhoto} error={shown('photo')} disabled={busy} />
      <Field label={t('papers.validUntil')} error={shown('date')}>
        {(p) => <input {...p} type="date" min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={FIELD} />}
      </Field>
      <Button type="submit" size="lg" full loading={busy}>
        {sending ? t('papers.uploading') : t('papers.renewSave')}
      </Button>
    </form>
  );
}

function RemoveSheet({ doc, workReadyDone, onClose }: { doc: VaultDocument | null; workReadyDone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const remove = useRemoveDocument();
  const costsTick = doc !== null && workReadyDone && WORK_PAPERS.includes(doc.kind);
  return (
    <ConfirmSheet
      open={doc !== null}
      onClose={onClose}
      title={t('papers.removeTitle')}
      body={costsTick ? t('papers.removeBodyWork') : t('papers.removeBody')}
      confirm={t('papers.removeYes')}
      danger
      busy={remove.isPending}
      onConfirm={() => {
        if (!doc) return;
        remove.mutate(doc.id, {
          onSuccess: () => {
            toast.show(t('papers.removed'));
            onClose();
          },
          onError: (e) => {
            onClose();
            toast.error(errorText(e));
          },
        });
      }}
    />
  );
}

/* ---------- companies that ask ---------- */

type RequestsQuery = ReturnType<typeof useDocumentRequests>;

const isShared = (r: DocumentRequest, now: number) => r.status === 'allowed' && r.stoppedAt === null && r.expiresAt !== null && Date.parse(r.expiresAt) > now;

function RequestsSection({ query, onAllow }: { query: RequestsQuery; onAllow: (r: DocumentRequest) => void }) {
  const { t } = useTranslation();
  if (query.isPending) return <Loading className="py-4" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const now = Date.now();
  const items = query.data.items;
  const waiting = items.filter((r) => r.status === 'pending');
  const shared = items.filter((r) => isShared(r, now));
  const earlier = items.filter((r) => r.status !== 'pending' && !isShared(r, now));

  return (
    <section aria-label={t('papers.requests.title')} className="flex flex-col gap-3">
      <h2 className="m-0 text-base font-extrabold text-ink">{t('papers.requests.title')}</h2>
      {items.length === 0 && <p className="m-0 rounded-2xl bg-white p-3.5 text-sm leading-[21px] text-muted">{t('papers.requests.none')}</p>}
      {waiting.length > 0 && (
        <Group title={t('papers.requests.waiting')}>
          {waiting.map((r) => (
            <RequestCard key={r.id} request={r} state="waiting" onAllow={onAllow} />
          ))}
        </Group>
      )}
      {shared.length > 0 && (
        <Group title={t('papers.requests.shared')}>
          {shared.map((r) => (
            <RequestCard key={r.id} request={r} state="shared" onAllow={onAllow} />
          ))}
        </Group>
      )}
      {earlier.length > 0 && (
        <Group title={t('papers.requests.earlier')}>
          {earlier.map((r) => (
            <RequestCard key={r.id} request={r} state="earlier" onAllow={onAllow} />
          ))}
        </Group>
      )}
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="m-0 text-[13px] font-extrabold uppercase tracking-wide text-muted-2">{title}</h3>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">{children}</ul>
    </div>
  );
}

function RequestCard({ request: r, state, onAllow }: { request: DocumentRequest; state: 'waiting' | 'shared' | 'earlier'; onAllow: (r: DocumentRequest) => void }) {
  const { t, i18n } = useTranslation();
  const decline = useDeclineRequest();
  const stop = useStopRequest();
  const [stopping, setStopping] = useState(false);
  const papers = (kinds: DocumentKind[]) => kinds.map((k) => t(`papers.kindShort.${k}`)).join(', ');

  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-white p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-words text-[15px] font-extrabold leading-snug text-ink">{r.company.name}</span>
        {r.company.verified && (
          <StatusChip tone="good" className="gap-1">
            <BadgeCheck size={14} strokeWidth={2.4} aria-hidden="true" />
            {t('papers.requests.verified')}
          </StatusChip>
        )}
      </div>
      <p className="m-0 break-words text-sm text-muted">{t('papers.requests.forJob', { title: r.job.title })}</p>

      {state === 'waiting' && (
        <>
          <p className="m-0 text-sm font-bold text-ink">{t('papers.requests.asked', { papers: papers(r.kinds) })}</p>
          <p className="m-0 text-xs font-semibold text-muted-2">{t('papers.requests.askedOn', { date: fullDate(r.createdAt, i18n.language) })}</p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => onAllow(r)}>
              {t('papers.requests.allow')}
            </Button>
            <Button
              variant="soft"
              className="flex-1"
              loading={decline.isPending}
              onClick={() =>
                decline.mutate(r.id, {
                  onSuccess: () => toast.show(t('papers.requests.declinedDone')),
                  onError: (e) => toast.error(errorText(e)),
                })
              }
            >
              {t('papers.requests.notNow')}
            </Button>
          </div>
        </>
      )}

      {state === 'shared' && (
        <>
          <p className="m-0 text-sm font-bold text-ink">{t('papers.requests.sharing', { papers: papers(r.shared) })}</p>
          {r.expiresAt && <p className="m-0 text-[13px] font-semibold text-ptGreen-700">{t('papers.requests.sharedUntil', { date: fullDate(r.expiresAt, i18n.language) })}</p>}
          <div>
            <h4 className="m-0 mb-1 text-xs font-extrabold text-muted">{t('papers.requests.views')}</h4>
            {r.views.length === 0 ? (
              <p className="m-0 text-[13px] text-muted-2">{t('papers.requests.noViews')}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {r.views.map((v, i) => (
                  <li key={`${v.kind}-${v.at}-${i}`} className="text-[13px] leading-[19px] text-muted">
                    {t('papers.requests.view', { company: r.company.name, paper: t(`papers.kindShort.${v.kind}`), date: `${fullDate(v.at, i18n.language)} ${clockTime(v.at, i18n.language)}` })}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Button variant="soft" className="text-ptRed-600" onClick={() => setStopping(true)}>
            {t('papers.requests.stop')}
          </Button>
          <ConfirmSheet
            open={stopping}
            onClose={() => setStopping(false)}
            title={t('papers.requests.stopTitle')}
            body={t('papers.requests.stopBody')}
            confirm={t('papers.requests.stopYes')}
            danger
            busy={stop.isPending}
            onConfirm={() =>
              stop.mutate(r.id, {
                onSuccess: () => {
                  setStopping(false);
                  toast.show(t('papers.requests.stopped'));
                },
                onError: (e) => {
                  setStopping(false);
                  toast.error(errorText(e));
                },
              })
            }
          />
        </>
      )}

      {state === 'earlier' && <p className="m-0 text-[13px] font-semibold text-muted">{earlierLine(r, t, i18n.language)}</p>}
    </li>
  );
}

function earlierLine(r: DocumentRequest, t: TFunction, lang: string): string {
  if (r.status === 'declined') return t('papers.requests.declined', { date: fullDate(r.answeredAt ?? r.createdAt, lang) });
  if (r.status === 'withdrawn') return t('papers.requests.withdrawn');
  if (r.stoppedAt) return t('papers.requests.stoppedOn', { date: fullDate(r.stoppedAt, lang) });
  return t('papers.requests.endedOn', { date: fullDate(r.expiresAt ?? r.answeredAt ?? r.createdAt, lang) });
}

/* ---------- "Allow": which papers, for how long ---------- */

const DAYS = [7, 14, 30] as const;

function AllowSheet({ request, docs, onClose, onAddFirst }: { request: DocumentRequest | null; docs: VaultDocument[]; onClose: () => void; onAddFirst: (kind: DocumentKind) => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={request !== null} onClose={onClose} title={t('papers.allow.title', { company: request?.company.name ?? '' })}>
      {request && <AllowForm key={request.id} request={request} docs={docs} onClose={onClose} onAddFirst={onAddFirst} />}
    </Sheet>
  );
}

function AllowForm({ request, docs, onClose, onAddFirst }: { request: DocumentRequest; docs: VaultDocument[]; onClose: () => void; onAddFirst: (kind: DocumentKind) => void }) {
  const { t, i18n } = useTranslation();
  const allow = useAllowRequest();
  const have = new Set(docs.filter(inBox).map((d) => d.kind));
  const [picked, setPicked] = useState<Set<DocumentKind>>(() => new Set(request.kinds.filter((k) => have.has(k))));
  const [days, setDays] = useState<(typeof DAYS)[number]>(14);
  const [showNumbers, setShowNumbers] = useState(false);
  const [tried, setTried] = useState(false);

  const toggle = (kind: DocumentKind) =>
    setPicked((before) => {
      const next = new Set(before);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  const hasNumber = [...picked].some((k) => NUMBER_ONLY.includes(k));
  const none = picked.size === 0;

  const send = () => {
    setTried(true);
    if (none || allow.isPending) return;
    allow.mutate(
      { id: request.id, body: { kinds: request.kinds.filter((k) => picked.has(k)), days, showNumbers: hasNumber && showNumbers } },
      {
        onSuccess: (done) => {
          toast.show(t('papers.allow.allowed', { date: done.expiresAt ? fullDate(done.expiresAt, i18n.language) : '' }));
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('papers.allow.title', { company: request.company.name })}
      </h2>
      <p className="m-0 break-words text-sm leading-[21px] text-muted">{t('papers.requests.forJob', { title: request.job.title })}</p>
      <p className="m-0 text-sm font-semibold leading-[21px] text-ink">{t('papers.allow.intro')}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {request.kinds.map((kind) => {
          const available = have.has(kind);
          return (
            <li key={kind} className="rounded-2xl border border-line p-3">
              {available ? (
                <label className="flex min-h-11 items-center gap-3 text-[15px] font-extrabold text-ink">
                  <input type="checkbox" checked={picked.has(kind)} onChange={() => toggle(kind)} className="h-5 w-5 flex-none accent-brand" />
                  <span className="min-w-0 break-words">{t(`papers.kind.${kind}`)}</span>
                </label>
              ) : (
                <div className="flex flex-col items-start gap-2">
                  <span className="break-words text-[15px] font-extrabold text-ink">{t(`papers.kind.${kind}`)}</span>
                  <span className="text-[13px] font-semibold text-muted-2">{t('papers.allow.missing', { papers: t(`papers.kindShort.${kind}`) })}</span>
                  <Button variant="outline" size="sm" onClick={() => onAddFirst(kind)}>
                    {t('papers.allow.addFirst')}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {tried && none && (
        <p role="alert" className="m-0 text-xs font-semibold text-ptRed-600">
          {t('papers.allow.nothing')}
        </p>
      )}
      <div>
        <p id="allow-days-label" className="m-0 mb-1.5 text-xs font-bold text-muted">
          {t('papers.allow.time')}
        </p>
        <div role="group" aria-labelledby="allow-days-label" className="flex gap-2">
          {DAYS.map((d) => (
            <Chip key={d} selected={days === d} onSelect={() => setDays(d)} className={cn('flex-1 flex-col !h-14 leading-tight')}>
              <span>{t('papers.allow.days', { n: d })}</span>
              {d === 14 && <span className="text-[11px] font-semibold opacity-80">{t('papers.allow.normal')}</span>}
            </Chip>
          ))}
        </div>
      </div>
      {hasNumber && (
        <div>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span className="text-sm font-bold text-ink">{t('papers.allow.showNumber')}</span>
            <Switch checked={showNumbers} onChange={setShowNumbers} label={t('papers.allow.showNumber')} />
          </div>
          <p className="m-0 text-xs leading-[18px] text-muted-2">{t('papers.allow.showNumberHint')}</p>
        </div>
      )}
      <p className="m-0 rounded-2xl bg-field p-3 text-xs leading-[18px] text-muted">{t('papers.allow.note')}</p>
      <Button type="submit" size="lg" full loading={allow.isPending}>
        {t('papers.allow.send')}
      </Button>
    </form>
  );
}
