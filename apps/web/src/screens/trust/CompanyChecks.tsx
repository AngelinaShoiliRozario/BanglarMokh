import { licenceNoSchema, registryCodeSchema, type CompanyCheckKind, type CompanyKind, type MyCompany, type MyCompanyChecks } from '@banglarmokh/contracts';
import { BadgeCheck, Building2, Receipt, ScrollText, ShieldCheck, UserCheck, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Field, FIELD } from '@/components/market/Field';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useMyCompany } from '@/lib/api/hooks/jobs';
import { useCompanyChecks, useSetCompanyKind, useSubmitCompanyCheck, useTrustFeatures, useUploadPrivateFile } from '@/lib/api/hooks/trust';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';
import { COMPANY_RENEW_DAYS, daysUntil, lastCompanyPaperDay } from '@/lib/trust';
import { fullDate, todayDay } from '@/lib/work';
import { PhotoPicker } from './PhotoPicker';
import { ProgressBar, StatusChip, TrustCard, type Tone } from './TrustCard';

type Item = MyCompanyChecks['items'][number];

const ICON: Record<CompanyCheckKind, LucideIcon> = {
  nipc: Building2,
  registry: ScrollText,
  tax: Receipt,
  social_security: ShieldCheck,
  contact_person: UserCheck,
  licence: BadgeCheck,
};
const TONE: Record<Item['status'], Tone> = { missing: 'plain', pending: 'wait', ok: 'good', failed: 'bad', expired: 'bad', revoked: 'bad' };

/**
 * "Company checks" (/company/checks): what a company or an agency sends to get the "Verified" tick, one card for each check.
 * Nothing is typed in by the company as a fact: a person of the team looks at each check and writes the date. It is drawn only
 * while the server says company checks are on.
 */
export function CompanyChecks() {
  const { t } = useTranslation();
  const features = useTrustFeatures();
  const mine = useMyCompany();

  return (
    <Screen className="bg-page">
      <TopBar title={t('companyTrust.checks.title')} fallback={paths.company} />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-4">
        {features.loading && <Loading />}
        {features.error !== null && !features.ready && <ErrorState error={features.error} onRetry={features.refetch} />}
        {features.ready && !features.companyChecks && <EmptyState title={t('companyTrust.checks.closed')} body={t('companyTrust.checks.closedBody')} className="py-16" />}
        {features.ready && features.companyChecks && mine.isPending && <Loading />}
        {features.ready && features.companyChecks && mine.isError && <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />}
        {features.ready && features.companyChecks && mine.data && mine.data.company === null && (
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
        {features.ready && features.companyChecks && mine.data?.company && <ChecksBody company={mine.data.company} />}
      </main>
    </Screen>
  );
}

function ChecksBody({ company }: { company: MyCompany }) {
  const { t } = useTranslation();
  const checks = useCompanyChecks(true);
  const [sheet, setSheet] = useState<CompanyCheckKind | null>(null);

  if (checks.isPending) return <Loading />;
  if (checks.isError) return <ErrorState error={checks.error} onRetry={() => void checks.refetch()} />;
  const data = checks.data;
  const done = data.items.filter((i) => i.status === 'ok').length;

  return (
    <>
      <p className="m-0 text-sm font-semibold leading-[21px] text-muted">{t('companyTrust.checks.lead')}</p>
      <ProgressBar value={done} max={data.items.length} label={t('companyTrust.checks.progress', { done, total: data.items.length })} />
      {data.suspended && <Note icon="triangle-exclamation">{t('companyTrust.checks.suspended')}</Note>}
      {!data.suspended && data.complete && data.verified && <p className="m-0 text-sm font-extrabold text-ptGreen-700">{t('companyTrust.checks.allDone')}</p>}
      <KindCard kind={data.kind} />
      {data.items.map((item) => (
        <CheckCard key={item.kind} item={item} company={company} suspended={data.suspended} onOpen={setSheet} />
      ))}
      <CheckSheet kind={sheet} onClose={() => setSheet(null)} />
    </>
  );
}

/* ---------- company or agency ---------- */

function KindCard({ kind }: { kind: CompanyKind }) {
  const { t } = useTranslation();
  const setKind = useSetCompanyKind();
  const [asked, setAsked] = useState<CompanyKind | null>(null);
  return (
    <section aria-label={t('companyTrust.checks.kindTitle')} className="flex flex-col gap-2.5 rounded-2xl bg-white p-3.5 shadow-sm">
      <h2 className="m-0 text-base font-extrabold leading-snug text-ink">{t('companyTrust.checks.kindTitle')}</h2>
      <div role="group" aria-label={t('companyTrust.checks.kindTitle')} className="flex gap-2">
        {(['company', 'agency'] as const).map((k) => (
          <Chip key={k} selected={kind === k} onSelect={() => k !== kind && setAsked(k)} className="min-w-0 flex-1">
            {t(`companyTrust.checks.kind.${k}`)}
          </Chip>
        ))}
      </div>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('companyTrust.checks.kindHint')}</p>
      <ConfirmSheet
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={t('companyTrust.checks.kindConfirm')}
        body={asked === 'agency' ? t('companyTrust.checks.toAgency') : t('companyTrust.checks.toCompany')}
        confirm={t('companyTrust.checks.kindYes')}
        busy={setKind.isPending}
        onConfirm={() => {
          if (!asked) return;
          setKind.mutate(asked, {
            onSuccess: () => {
              setAsked(null);
              toast.show(t('companyTrust.checks.kindSaved'));
            },
            onError: (e) => {
              setAsked(null);
              toast.error(errorText(e));
            },
          });
        }}
      />
    </section>
  );
}

/* ---------- one check ---------- */

function CheckCard({ item, company, suspended, onOpen }: { item: Item; company: MyCompany; suspended: boolean; onOpen: (kind: CompanyCheckKind) => void }) {
  const { t, i18n } = useTranslation();
  const submit = useSubmitCompanyCheck();
  const Icon = ICON[item.kind];
  const renewable = item.status === 'ok' && item.expiresAt !== null && daysUntil(item.expiresAt.slice(0, 10)) <= COMPANY_RENEW_DAYS;
  const canSend = !suspended && (item.status === 'missing' || item.status === 'failed' || item.status === 'expired' || renewable);
  const label = item.status === 'missing' ? t('companyTrust.checks.send') : item.status === 'failed' ? t('companyTrust.checks.sendAgain') : t('companyTrust.checks.sendNew');
  const needsNipc = item.kind === 'nipc' && !company.nipc;

  const sendNipc = () => {
    if (submit.isPending) return;
    submit.mutate(
      { kind: 'nipc' },
      {
        onSuccess: () => toast.show(t('companyTrust.checks.sent')),
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  let action: ReactNode = null;
  if (canSend && needsNipc) {
    action = (
      <>
        <p className="m-0 text-[13px] font-semibold text-muted">{t('companyTrust.checks.nipc.missing')}</p>
        <ButtonLink to={paths.company} variant="outline" size="sm" className="self-start">
          {t('companyTrust.checks.nipc.add')}
        </ButtonLink>
      </>
    );
  } else if (canSend && item.kind === 'nipc') {
    action = (
      <>
        <p className="m-0 text-[13px] font-semibold text-muted">{t('companyTrust.checks.nipc.yours', { nipc: company.nipc ?? '' })}</p>
        <Button size="lg" full loading={submit.isPending} onClick={sendNipc}>
          {label}
        </Button>
      </>
    );
  } else if (canSend) {
    action = (
      <Button size="lg" full onClick={() => onOpen(item.kind)}>
        {label}
      </Button>
    );
  }

  return (
    <TrustCard icon={<Icon size={22} aria-hidden="true" />} title={t(`companyTrust.checks.items.${item.kind}.title`)} chip={<StatusChip tone={TONE[item.status]}>{t(`companyTrust.checks.status.${item.status}`)}</StatusChip>}>
      <p className="m-0 text-sm leading-[21px] text-muted">{t(`companyTrust.checks.items.${item.kind}.body`)}</p>
      {(item.status === 'ok' || item.status === 'expired') && (
        <div className="flex flex-col gap-0.5">
          {item.checkedAt && <p className="m-0 text-[13px] font-bold text-ptGreen-700">{t('companyTrust.checks.checkedOn', { date: fullDate(item.checkedAt, i18n.language) })}</p>}
          {item.status === 'ok' && item.expiresAt && <p className="m-0 text-[13px] font-semibold text-muted">{t('companyTrust.checks.goodUntil', { date: fullDate(item.expiresAt, i18n.language) })}</p>}
        </div>
      )}
      {/* The checker's words are plain text for the company. React shows them as text only. */}
      {item.status === 'failed' && item.note && <p className="m-0 rounded-xl bg-ptRed-50 p-3 text-[13px] font-semibold leading-[19px] text-ptRed-600">{t('companyTrust.checks.reason', { note: item.note })}</p>}
      {item.status === 'revoked' && <p className="m-0 text-[13px] font-semibold text-ptRed-600">{t('companyTrust.checks.revoked')}</p>}
      {action}
    </TrustCard>
  );
}

/* ---------- the forms (each exists only while its sheet is open, so photos are not kept in memory) ---------- */

function CheckSheet({ kind, onClose }: { kind: CompanyCheckKind | null; onClose: () => void }) {
  const { t } = useTranslation();
  const titles: Record<CompanyCheckKind, string> = {
    nipc: t('companyTrust.checks.items.nipc.title'),
    registry: t('companyTrust.checks.registry.title'),
    tax: t('companyTrust.checks.items.tax.title'),
    social_security: t('companyTrust.checks.items.social_security.title'),
    contact_person: t('companyTrust.checks.contact.title'),
    licence: t('companyTrust.checks.licence.title'),
  };
  return (
    <Sheet open={kind !== null} onClose={onClose} title={kind ? titles[kind] : ''}>
      {kind === 'registry' && <RegistryForm onClose={onClose} />}
      {(kind === 'tax' || kind === 'social_security') && <PaperForm kind={kind} onClose={onClose} />}
      {kind === 'contact_person' && <ContactForm onClose={onClose} />}
      {kind === 'licence' && <LicenceForm onClose={onClose} />}
    </Sheet>
  );
}

function FormShell({ title, onSubmit, children }: { title: string; onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 break-words pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {title}
      </h2>
      {children}
    </form>
  );
}

/** "123412341234" becomes "1234-1234-1234" while the person types, so the dashes are never a mistake. */
function formatRegistryCode(text: string): string {
  return text
    .replace(/\D/g, '')
    .slice(0, 12)
    .replace(/(\d{4})(?=\d)/g, '$1-');
}

function RegistryForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const submit = useSubmitCompanyCheck();
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const valid = registryCodeSchema.safeParse(code).success;

  const send = () => {
    setTried(true);
    if (!valid || submit.isPending) return;
    submit.mutate(
      { kind: 'registry', code },
      {
        onSuccess: () => {
          toast.show(t('companyTrust.checks.sent'));
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  return (
    <FormShell title={t('companyTrust.checks.registry.title')} onSubmit={send}>
      <p className="m-0 text-sm leading-[21px] text-muted">{t('companyTrust.checks.items.registry.body')}</p>
      <Field label={t('companyTrust.checks.registry.label')} hint={t('companyTrust.checks.registry.hint')} error={tried && !valid ? t('companyTrust.checks.registry.error') : null}>
        {(p) => (
          <input
            {...p}
            value={code}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            maxLength={14}
            placeholder="1234-1234-1234"
            onChange={(e) => setCode(formatRegistryCode(e.target.value))}
            className={FIELD}
          />
        )}
      </Field>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('companyTrust.checks.registry.note')}</p>
      <Button type="submit" size="lg" full loading={submit.isPending}>
        {t('companyTrust.checks.send')}
      </Button>
    </FormShell>
  );
}

function PaperForm({ kind, onClose }: { kind: 'tax' | 'social_security'; onClose: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadPrivateFile();
  const submit = useSubmitCompanyCheck();
  const [photo, setPhoto] = useState<File | null>(null);
  const [day, setDay] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const today = todayDay();
  const last = lastCompanyPaperDay();

  const errors = {
    photo: photo ? null : t('companyTrust.checks.paper.errors.photo'),
    day: !/^\d{4}-\d{2}-\d{2}$/.test(day) ? t('companyTrust.checks.paper.errors.day') : day < today || day > last ? t('companyTrust.checks.paper.errors.range') : null,
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);
  const busy = sending || submit.isPending;

  const send = async () => {
    setTried(true);
    if (errors.photo || errors.day || busy || !photo) return;
    try {
      setSending(true);
      const file = await upload.mutateAsync({ purpose: 'check', file: photo });
      await submit.mutateAsync({ kind, fileId: file.id, validUntil: day });
      toast.show(t('companyTrust.checks.sent'));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <FormShell title={t(`companyTrust.checks.items.${kind}.title`)} onSubmit={() => void send()}>
      <p className="m-0 text-sm leading-[21px] text-muted">{t(`companyTrust.checks.items.${kind}.body`)}</p>
      <PhotoPicker label={t('companyTrust.checks.paper.photo')} hint={t('companyTrust.checks.paper.photoHint')} value={photo} onChange={setPhoto} error={shown('photo')} disabled={busy} />
      <Field label={t('companyTrust.checks.paper.lastDay')} hint={t('companyTrust.checks.paper.lastDayHint')} error={shown('day')}>
        {(p) => <input {...p} type="date" min={today} max={last} value={day} onChange={(e) => setDay(e.target.value)} className={FIELD} />}
      </Field>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('companyTrust.checks.paper.note')}</p>
      <Button type="submit" size="lg" full loading={busy}>
        {t('companyTrust.checks.paper.send')}
      </Button>
    </FormShell>
  );
}

function ContactForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadPrivateFile();
  const submit = useSubmitCompanyCheck();
  const [selfie, setSelfie] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState<number | null>(null);

  const errors = {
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
      await submit.mutateAsync({ kind: 'contact_person', selfieFileId: first.id, idFileId: second.id });
      toast.show(t('companyTrust.checks.sent'));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(null);
    }
  };

  return (
    <FormShell title={t('companyTrust.checks.contact.title')} onSubmit={() => void send()}>
      <p className="m-0 text-sm leading-[21px] text-muted">{t('companyTrust.checks.contact.intro')}</p>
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
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('companyTrust.checks.contact.note')}</p>
      <Button type="submit" size="lg" full loading={busy}>
        {sending !== null ? t('checks.idSheet.sending', { current: sending, total: 2 }) : t('companyTrust.checks.contact.send')}
      </Button>
    </FormShell>
  );
}

function LicenceForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const submit = useSubmitCompanyCheck();
  const [no, setNo] = useState('');
  const [tried, setTried] = useState(false);
  const valid = licenceNoSchema.safeParse(no).success;

  const send = () => {
    setTried(true);
    if (!valid || submit.isPending) return;
    submit.mutate(
      { kind: 'licence', licenceNo: no.trim() },
      {
        onSuccess: () => {
          toast.show(t('companyTrust.checks.sent'));
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  return (
    <FormShell title={t('companyTrust.checks.licence.title')} onSubmit={send}>
      <p className="m-0 text-sm leading-[21px] text-muted">{t('companyTrust.checks.items.licence.body')}</p>
      <Field label={t('companyTrust.checks.licence.label')} hint={t('companyTrust.checks.licence.hint')} error={tried && !valid ? t('companyTrust.checks.licence.error') : null}>
        {(p) => <input {...p} value={no} maxLength={30} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setNo(e.target.value)} className={FIELD} />}
      </Field>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('companyTrust.checks.licence.note')}</p>
      <Button type="submit" size="lg" full loading={submit.isPending}>
        {t('companyTrust.checks.licence.send')}
      </Button>
    </FormShell>
  );
}
