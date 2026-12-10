import { paperNumberSchema, type IdPaperKind, type LevelState, type Reference, type ReferenceStatus, type WorkEntry } from '@banglarmokh/contracts';
import { BadgeCheck, FileCheck2, Phone, Trash2, UserCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, FIELD } from '@/components/market/Field';
import { Screen } from '@/components/layout/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Flag } from '@/components/ui/Flags';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import type { Country } from '@/lib/api/endpoints';
import { useWorkCard } from '@/lib/api/hooks/profile';
import {
  useAskReference,
  useMyReferences,
  useMyVerification,
  useRemoveReference,
  useSubmitId,
  useSubmitWorkReady,
  useTrustFeatures,
  useUploadPrivateFile,
} from '@/lib/api/hooks/trust';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { DIAL, looksLikeNumber, PLACEHOLDER } from '@/lib/phone';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { daysUntil, ENDS_SOON_DAYS } from '@/lib/trust';
import { fullDate } from '@/lib/work';
import { PhotoPicker } from './PhotoPicker';
import { Checklist, ProgressBar, StatusChip, TrustCard, type Tone } from './TrustCard';

const TONE: Record<LevelState['status'], Tone> = { none: 'plain', pending: 'wait', approved: 'good', rejected: 'bad', expired: 'bad', revoked: 'bad' };
const REF_TONE: Record<ReferenceStatus, Tone> = { sent: 'wait', confirmed: 'good', declined: 'bad', expired: 'plain' };

/**
 * "My checks" (/profile/verify): the four ticks of a person and what each one needs. Every part appears only when its switch is
 * on (the server says which). Nothing here can be bought: a tick comes from showing papers to a person who checks them.
 */
export function MyChecks() {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const anyOn = features.verification || features.references;

  return (
    <Screen className="bg-page">
      <TopBar title={t('checks.title')} fallback={paths.myProfile} />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-4">
        {features.loading && <Loading />}
        {features.error !== null && !features.ready && <ErrorState error={features.error} onRetry={features.refetch} />}
        {features.ready && !anyOn && <EmptyState title={t('checks.closed')} body={t('checks.closedBody')} className="py-16" />}
        {features.ready && anyOn && (
          <>
            <p className="m-0 text-sm font-semibold leading-[21px] text-muted">{t('checks.lead')}</p>
            <PhoneCard />
            {features.verification && <IdCard />}
            {features.verification && features.privateDocuments && <WorkReadyCard />}
            {features.references && <ReferencesCard />}
            <Note>{t('checks.honest')}</Note>
          </>
        )}
      </main>
    </Screen>
  );
}

/* ---------- level 1: phone ---------- */

function PhoneCard() {
  const { t, i18n } = useTranslation();
  const me = useSession((s) => s.me);
  const at = me?.trust.find((tick) => tick.level === 'phone')?.at;
  return (
    <TrustCard icon={<Phone size={22} aria-hidden="true" />} title={t('checks.phone.title')} chip={<StatusChip tone="good">{t('checks.status.approved')}</StatusChip>}>
      <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.phone.body')}</p>
      {at && <p className="m-0 text-[13px] font-bold text-ptGreen-700">{t('checks.checkedOn', { date: fullDate(at, i18n.language) })}</p>}
    </TrustCard>
  );
}

/** The lines every level shows under its title: the date it was checked, until when it is good, and (for a renewal) that the old tick still counts. */
function Dates({ state }: { state: LevelState }) {
  const { t, i18n } = useTranslation();
  if (state.status !== 'approved') return null;
  return (
    <div className="flex flex-col gap-0.5">
      {state.checkedAt && <p className="m-0 text-[13px] font-bold text-ptGreen-700">{t('checks.checkedOn', { date: fullDate(state.checkedAt, i18n.language) })}</p>}
      {state.expiresAt && <p className="m-0 text-[13px] font-semibold text-muted">{t('checks.goodUntil', { date: fullDate(state.expiresAt, i18n.language) })}</p>}
    </div>
  );
}

function Reason({ state }: { state: LevelState }) {
  const { t } = useTranslation();
  if (state.status !== 'rejected' || !state.note) return null;
  // The checker's words are plain text for the person. React shows them as text only.
  return <p className="m-0 rounded-xl bg-ptRed-50 p-3 text-[13px] font-semibold leading-[19px] text-ptRed-600">{t('checks.reason', { note: state.note })}</p>;
}

/* ---------- level 2: ID check ---------- */

function IdCard() {
  const { t } = useTranslation();
  const verification = useMyVerification(true);
  const [open, setOpen] = useState(false);

  if (verification.isPending) return <Loading className="py-6" />;
  if (verification.isError) return <ErrorState error={verification.error} onRetry={() => void verification.refetch()} />;
  const state = verification.data.id;
  const renewable = state.status === 'approved' && !state.renewing && state.expiresAt !== null && daysUntil(state.expiresAt.slice(0, 10)) <= ENDS_SOON_DAYS;
  const canStart = state.status === 'none' || state.status === 'expired' || state.status === 'rejected' || renewable;

  return (
    <TrustCard icon={<UserCheck size={22} aria-hidden="true" />} title={t('checks.id.title')} chip={<StatusChip tone={TONE[state.status]}>{t(`checks.status.${state.status}`)}</StatusChip>}>
      {state.status === 'none' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.id.body')}</p>}
      {state.status === 'pending' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.id.waiting')}</p>}
      {state.status === 'rejected' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.id.rejected')}</p>}
      {state.status === 'expired' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.id.expired')}</p>}
      {state.status === 'revoked' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.id.revoked')}</p>}
      <Dates state={state} />
      <Reason state={state} />
      {state.renewing && <p className="m-0 text-[13px] font-semibold text-muted">{t('checks.workReady.stillCounts')}</p>}
      {canStart && (
        <>
          <Button size="lg" full onClick={() => setOpen(true)}>
            {state.status === 'none' ? t('checks.id.start') : state.status === 'expired' ? t('checks.id.start') : t('checks.id.again')}
          </Button>
          <p className="m-0 text-xs leading-[18px] text-muted-2">{t('checks.id.kept')}</p>
        </>
      )}
      <IdCheckSheet open={open} onClose={() => setOpen(false)} />
    </TrustCard>
  );
}

const ID_PAPERS: readonly IdPaperKind[] = ['passport', 'residence_permit', 'id_card'];

function IdCheckSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('checks.idSheet.title')}>
      {/* The form exists only while the sheet is open, so the two photos are not kept in memory after it is closed. */}
      {open && <IdCheckForm onClose={onClose} />}
    </Sheet>
  );
}

function IdCheckForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadPrivateFile();
  const submit = useSubmitId();
  const [paper, setPaper] = useState<IdPaperKind>('passport');
  const [number, setNumber] = useState('');
  const [selfie, setSelfie] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState<number | null>(null);

  const errors = {
    number: paperNumberSchema.safeParse(number).success ? null : t('checks.idSheet.errors.number'),
    selfie: selfie ? null : t('checks.idSheet.errors.selfie'),
    photo: photo ? null : t('checks.idSheet.errors.paperPhoto'),
    consent: consent ? null : t('checks.idSheet.errors.consent'),
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);
  const busy = sending !== null || submit.isPending;

  const send = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || busy || !selfie || !photo) return;
    try {
      setSending(1);
      const first = await upload.mutateAsync({ purpose: 'check', file: selfie });
      setSending(2);
      const second = await upload.mutateAsync({ purpose: 'check', file: photo });
      await submit.mutateAsync({ paper, number: number.trim(), selfieFileId: first.id, idFileId: second.id });
      toast.show(t('checks.idSheet.sent'));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(null);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('checks.idSheet.title')}
      </h2>
      <div>
        <p id="id-paper-label" className="m-0 mb-1.5 text-xs font-bold text-muted">
          {t('checks.idSheet.paper')}
        </p>
        <div role="group" aria-labelledby="id-paper-label" className="flex flex-wrap gap-2">
          {ID_PAPERS.map((kind) => (
            <Chip key={kind} selected={paper === kind} onSelect={() => setPaper(kind)}>
              {t(`checks.idSheet.paperKind.${kind}`)}
            </Chip>
          ))}
        </div>
      </div>
      <Field label={t('checks.idSheet.number')} hint={t('checks.idSheet.numberHint')} error={shown('number')}>
        {(p) => <input {...p} value={number} maxLength={30} autoComplete="off" autoCapitalize="characters" onChange={(e) => setNumber(e.target.value)} className={FIELD} />}
      </Field>
      <PhotoPicker label={t('checks.idSheet.selfie')} hint={t('checks.idSheet.selfieHint')} value={selfie} onChange={setSelfie} capture="user" error={shown('selfie')} disabled={busy} />
      <PhotoPicker label={t('checks.idSheet.paperPhoto')} hint={t('checks.idSheet.paperPhotoHint')} value={photo} onChange={setPhoto} error={shown('photo')} disabled={busy} />
      <div>
        <label className="flex min-h-11 items-start gap-3 text-sm font-semibold leading-[21px] text-ink">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 flex-none accent-brand" />
          <span>{t('checks.idSheet.consent')}</span>
        </label>
        {shown('consent') && (
          <p role="alert" className="m-0 mt-1 text-xs font-semibold text-ptRed-600">
            {shown('consent')}
          </p>
        )}
      </div>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('checks.id.kept')}</p>
      <Button type="submit" size="lg" full loading={busy}>
        {sending !== null ? t('checks.idSheet.sending', { current: sending, total: 2 }) : t('checks.idSheet.send')}
      </Button>
    </form>
  );
}

/* ---------- level 3: Work-ready ---------- */

function WorkReadyCard() {
  const { t } = useTranslation();
  const verification = useMyVerification(true);
  const send = useSubmitWorkReady();

  if (verification.isPending) return <Loading className="py-6" />;
  if (verification.isError) return null; // the ID card above already shows the error and a retry button
  const { workReady: state, workReadyProgress: progress, permitEndsSoon } = verification.data;
  const complete = progress.total > 0 && progress.done >= progress.total;
  const onSend = () =>
    send.mutate(undefined, {
      onSuccess: () => toast.show(t('checks.workReady.sent')),
      onError: (e) => toast.error(errorText(e)),
    });
  const canSend = (state.status === 'none' || state.status === 'rejected' || state.status === 'expired') && complete;
  const needMore = (state.status === 'none' || state.status === 'rejected' || state.status === 'expired') && !complete;
  const renewalOpen = state.status === 'approved' && permitEndsSoon && !state.renewing;

  return (
    <TrustCard icon={<FileCheck2 size={22} aria-hidden="true" />} title={t('checks.workReady.title')} chip={<StatusChip tone={TONE[state.status]}>{t(`checks.status.${state.status}`)}</StatusChip>}>
      {state.status === 'none' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.workReady.body')}</p>}
      {state.status === 'pending' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.workReady.waiting')}</p>}
      {state.status === 'rejected' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.workReady.rejected')}</p>}
      {state.status === 'expired' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.workReady.expired')}</p>}
      {state.status === 'revoked' && <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.workReady.revoked')}</p>}
      <Dates state={state} />
      <Reason state={state} />
      {state.renewing && (
        <>
          <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.workReady.waiting')}</p>
          <p className="m-0 text-[13px] font-semibold text-muted">{t('checks.workReady.stillCounts')}</p>
        </>
      )}

      {state.status !== 'revoked' && state.status !== 'pending' && !state.renewing && (
        <>
          <ProgressBar value={progress.done} max={progress.total} label={`${t('checks.workReady.title')}: ${t('checks.workReady.progress', { done: progress.done, total: progress.total })}`} />
          <Checklist
            items={progress.items.map((item) => ({ key: item.key, label: t(`checks.workReady.items.${item.key}`), done: item.done, doneLabel: t('checks.status.approved'), todoLabel: t('checks.status.none') }))}
          />
        </>
      )}

      {renewalOpen && (
        <>
          <p className="m-0 rounded-xl bg-amber-50 p-3 text-[13px] font-semibold leading-[19px] text-amber-900">{t('checks.workReady.endsSoon')}</p>
          <ButtonLink to={paths.documents} variant="outline" size="lg" full>
            {t('checks.workReady.newPermit')}
          </ButtonLink>
          <Button size="lg" full loading={send.isPending} onClick={onSend}>
            {t('checks.workReady.sendNew')}
          </Button>
        </>
      )}
      {needMore && (
        <ButtonLink to={paths.documents} size="lg" full>
          {t('checks.workReady.addMissing')}
        </ButtonLink>
      )}
      {canSend && (
        <Button size="lg" full loading={send.isPending} onClick={onSend}>
          {t('checks.workReady.send')}
        </Button>
      )}
    </TrustCard>
  );
}

/* ---------- level 4: references ---------- */

function ReferencesCard() {
  const { t, i18n } = useTranslation();
  const refs = useMyReferences(true);
  const remove = useRemoveReference();
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState<Reference | null>(null);

  if (refs.isPending) return <Loading className="py-6" />;
  if (refs.isError) return <ErrorState error={refs.error} onRetry={() => void refs.refetch()} />;
  const { items, confirmed, needed } = refs.data;
  const done = confirmed >= needed;

  return (
    <TrustCard
      icon={<Users size={22} aria-hidden="true" />}
      title={t('checks.references.title')}
      chip={<StatusChip tone={done ? 'good' : 'plain'}>{done ? t('checks.status.approved') : t('checks.references.progress', { done: confirmed, needed })}</StatusChip>}
    >
      <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.references.body')}</p>
      {items.length === 0 ? (
        <p className="m-0 text-sm font-semibold text-muted-2">{t('checks.references.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((r) => (
            <li key={r.id} className="flex items-start gap-2 rounded-xl border border-line p-3">
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="break-words text-[15px] font-extrabold leading-snug text-ink">{r.refereeName}</span>
                <span className="break-words text-[13px] text-muted">
                  {r.employer}
                  {r.relation ? ` · ${t(`checks.references.relation.${r.relation}`)}` : ''}
                </span>
                <StatusChip tone={REF_TONE[r.status]}>{t(`checks.references.status.${r.status}`)}</StatusChip>
                {r.status === 'sent' && <span className="text-xs font-semibold text-muted-2">{t('checks.references.until', { date: fullDate(r.expiresAt, i18n.language) })}</span>}
                {r.status === 'confirmed' && r.confirmedAt && <span className="text-xs font-semibold text-muted-2">{t('checks.references.confirmedOn', { date: fullDate(r.confirmedAt, i18n.language) })}</span>}
              </div>
              <Button variant="ghost" size="sm" aria-label={t('checks.references.remove', { name: r.refereeName })} className="h-11 w-11 flex-none px-0 text-ptRed-600 hover:bg-ptRed-50" onClick={() => setRemoving(r)}>
                <Trash2 size={18} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant={done ? 'soft' : 'primary'} size="lg" full icon={<BadgeCheck size={20} aria-hidden="true" />} onClick={() => setAsking(true)}>
        {t('checks.references.ask')}
      </Button>
      <AskReferenceSheet open={asking} onClose={() => setAsking(false)} existing={items} />
      <ConfirmSheet
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={t('checks.references.removeTitle')}
        body={t('checks.references.removeBody')}
        confirm={t('checks.references.removeYes')}
        danger
        busy={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              setRemoving(null);
              toast.show(t('checks.references.removed'));
            },
            onError: (e) => {
              setRemoving(null);
              toast.error(errorText(e));
            },
          });
        }}
      />
    </TrustCard>
  );
}

function AskReferenceSheet({ open, onClose, existing }: { open: boolean; onClose: () => void; existing: Reference[] }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('checks.references.askTitle')}>
      {open && <AskReferenceForm onClose={onClose} existing={existing} />}
    </Sheet>
  );
}

/** A job that already has a live request (waiting or confirmed), or one from the same company, cannot be asked again: the server says no too. */
function takenJobs(existing: Reference[]) {
  const live = existing.filter((r) => r.status === 'sent' || r.status === 'confirmed');
  return { works: new Set(live.map((r) => r.workId)), employers: new Set(live.map((r) => r.employer.trim().toLowerCase())) };
}

function AskReferenceForm({ onClose, existing }: { onClose: () => void; existing: Reference[] }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const work = useWorkCard(me?.id, true);
  const ask = useAskReference();
  const [workId, setWorkId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [country, setCountry] = useState<Country>('PT');
  const [number, setNumber] = useState('');
  const [tried, setTried] = useState(false);

  const taken = takenJobs(existing);
  const isTaken = (job: WorkEntry) => taken.works.has(job.id) || taken.employers.has(job.employer.trim().toLowerCase());
  const errors = {
    job: workId ? null : t('checks.references.errors.job'),
    name: name.trim().length >= 2 ? null : t('checks.references.errors.name'),
    phone: looksLikeNumber(number) ? null : t('checks.references.errors.phone'),
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);

  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || ask.isPending || !workId) return;
    ask.mutate(
      { workId, refereeName: name.trim(), country, number: number.trim() },
      {
        onSuccess: () => {
          toast.show(t('checks.references.sent'));
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  const history = work.data?.history ?? [];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('checks.references.askTitle')}
      </h2>
      <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.references.askIntro')}</p>

      {work.isPending && <Loading className="py-4" />}
      {work.isError && <ErrorState error={work.error} onRetry={() => void work.refetch()} />}
      {work.isSuccess && history.length === 0 && (
        <div className="flex flex-col gap-2.5 rounded-2xl bg-field p-3.5">
          <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.references.noJobs')}</p>
          <ButtonLink to={paths.myProfile} variant="outline" size="md">
            {t('checks.references.addJob')}
          </ButtonLink>
        </div>
      )}
      {work.isSuccess && history.length > 0 && (
        <>
          <div>
            <p id="ref-job-label" className="m-0 mb-1.5 text-xs font-bold text-muted">
              {t('checks.references.job')}
            </p>
            <ul role="radiogroup" aria-labelledby="ref-job-label" className="m-0 flex list-none flex-col gap-2 p-0">
              {history.map((job) => {
                const blocked = isTaken(job);
                const chosen = workId === job.id;
                return (
                  <li key={job.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      disabled={blocked}
                      onClick={() => setWorkId(job.id)}
                      className={cn(
                        'flex min-h-14 w-full flex-col items-start justify-center rounded-2xl border-[1.5px] px-3.5 py-2 text-left transition disabled:opacity-60',
                        chosen ? 'border-ptGreen-600 bg-brand-tint' : 'border-line-2 bg-white hover:bg-slate-50',
                      )}
                    >
                      <span className="break-words text-[15px] font-extrabold leading-snug text-ink">{job.title}</span>
                      <span className="break-words text-[13px] text-muted">{job.employer}</span>
                      {blocked && <span className="text-xs font-semibold text-muted-2">{t('checks.references.jobTaken')}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {shown('job') && (
              <p role="alert" className="m-0 mt-1.5 text-xs font-semibold text-ptRed-600">
                {shown('job')}
              </p>
            )}
          </div>
          <Field label={t('checks.references.name')} hint={t('checks.references.nameExample')} error={shown('name')}>
            {(p) => <input {...p} value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} className={FIELD} />}
          </Field>
          <div>
            <p id="ref-country-label" className="m-0 mb-1.5 text-xs font-bold text-muted">
              {t('checks.references.country')}
            </p>
            <div role="group" aria-labelledby="ref-country-label" className="flex gap-2">
              {(['PT', 'BD'] as const).map((c) => (
                <Chip key={c} selected={country === c} onSelect={() => setCountry(c)} className="flex-1">
                  <Flag country={c} />
                  {DIAL[c]}
                </Chip>
              ))}
            </div>
          </div>
          <Field label={t('checks.references.phone')} hint={t('checks.references.phoneHint')} error={shown('phone')}>
            {(p) => <input {...p} type="tel" inputMode="tel" value={number} maxLength={20} autoComplete="off" placeholder={PLACEHOLDER[country]} onChange={(e) => setNumber(e.target.value)} className={FIELD} />}
          </Field>
          <Note>{t('checks.references.rules')}</Note>
          <Button type="submit" size="lg" full loading={ask.isPending}>
            {t('checks.references.send')}
          </Button>
        </>
      )}
    </form>
  );
}

