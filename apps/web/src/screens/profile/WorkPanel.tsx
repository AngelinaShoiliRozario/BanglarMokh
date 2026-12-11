import type { Training, UserProfile, WorkEntry } from '@banglarmokh/contracts';
import { BadgeCheck, Briefcase, FileText, GraduationCap, Pencil, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, FIELD } from '@/components/market/Field';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/Toast';
import { useRemoveTraining, useRemoveWork, useSaveTraining, useSaveWork, useWorkCard } from '@/lib/api/hooks/profile';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { fullDate, periodText } from '@/lib/work';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The "Work & CV" tab: the jobs a person did and the training and licences they hold. On your own page every row can be
 * changed and there are "add" buttons. The server decides what a visitor may see (the work card follows the person's choice:
 * friends only, or everyone), so a visitor who may not see it simply gets empty lists.
 */
export function WorkPanel({ profile, own }: { profile: UserProfile; own: boolean }) {
  const { t, i18n } = useTranslation();
  const card = useWorkCard(profile.id, own);
  const [job, setJob] = useState<WorkEntry | 'new' | null>(null);
  const [course, setCourse] = useState<Training | 'new' | null>(null);

  if (card.isPending) return <Loading className="py-8" />;
  if (card.isError) return <ErrorState error={card.error} onRetry={() => void card.refetch()} />;
  const { history, training } = card.data;
  const nothing = history.length === 0 && training.length === 0;

  return (
    <section aria-label={t('profile.tabs.work')} className="flex flex-col gap-5">
      {own && (
        <div className="flex items-center gap-3 rounded-2xl bg-brand-tint p-3.5">
          <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-white text-ptGreen-600">
            <FileText size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[15px] font-extrabold text-ink">{t('work.tab.cvTitle')}</h2>
            <p className="m-0 text-xs leading-[18px] text-muted">{t('work.tab.cvBody')}</p>
          </div>
          <ButtonLink to={paths.cv} size="sm" className="flex-none">
            {t('work.tab.cvOpen')}
          </ButtonLink>
        </div>
      )}

      {!own && nothing && <EmptyState body={t('work.overview.empty')} className="py-8" />}

      {(own || history.length > 0) && (
        <Block title={t('work.tab.history')} icon={<Briefcase size={18} aria-hidden="true" />}>
          {history.length === 0 ? (
            <p className="m-0 text-sm leading-[21px] text-muted">{own ? t('work.tab.noHistoryOwn') : t('work.tab.noHistory')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {history.map((w) => (
                <Row
                  key={w.id}
                  title={w.title}
                  line={[w.employer, w.city ? cityLabel(t, w.city) : ''].filter(Boolean).join(' · ')}
                  extra={periodText(w.startMonth, w.endMonth, i18n.language, t('work.tab.now'))}
                  confirmed={w.confirmed}
                  editLabel={own ? t('work.tab.editJob', { title: w.title }) : undefined}
                  onEdit={() => setJob(w)}
                />
              ))}
            </ul>
          )}
          {own && (
            <Button variant="tile" full icon={<Plus size={18} aria-hidden="true" />} className="mt-2 font-extrabold" onClick={() => setJob('new')}>
              {t('work.tab.addJob')}
            </Button>
          )}
        </Block>
      )}

      {(own || training.length > 0) && (
        <Block title={t('work.tab.training')} icon={<GraduationCap size={18} aria-hidden="true" />}>
          {training.length === 0 ? (
            <p className="m-0 text-sm leading-[21px] text-muted">{own ? t('work.tab.noTrainingOwn') : t('work.tab.noTraining')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {training.map((c) => (
                <Row
                  key={c.id}
                  title={c.title}
                  line={[t(`work.tab.kind.${c.kind}`), c.issuer, c.year ? String(c.year) : ''].filter(Boolean).join(' · ')}
                  extra={c.validUntil ? t('work.tab.validUntil', { date: fullDate(c.validUntil, i18n.language) }) : ''}
                  editLabel={own ? t('work.tab.editTraining', { title: c.title }) : undefined}
                  onEdit={() => setCourse(c)}
                />
              ))}
            </ul>
          )}
          {own && (
            <Button variant="tile" full icon={<Plus size={18} aria-hidden="true" />} className="mt-2 font-extrabold" onClick={() => setCourse('new')}>
              {t('work.tab.addTraining')}
            </Button>
          )}
        </Block>
      )}

      {own && <JobSheet entry={job} onClose={() => setJob(null)} />}
      {own && <CourseSheet entry={course} onClose={() => setCourse(null)} />}
    </section>
  );
}

function Block({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div>
      <h2 className="m-0 mb-2.5 flex items-center gap-2 text-base font-extrabold text-ink">
        <span className="text-ptGreen-600">{icon}</span>
        {title}
      </h2>
      {children}
    </div>
  );
}

interface RowProps {
  title: string;
  line: string;
  extra: string;
  confirmed?: boolean;
  /** Only on your own page: the row becomes a button that opens the edit sheet. */
  editLabel?: string;
  onEdit: () => void;
}

function Row({ title, line, extra, confirmed = false, editLabel, onEdit }: RowProps) {
  const { t } = useTranslation();
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[15px] font-extrabold leading-snug text-ink">{title}</span>
        {line && <span className="block break-words text-[13px] leading-[19px] text-muted">{line}</span>}
        {extra && <span className="block text-[13px] font-semibold leading-[19px] text-muted-2">{extra}</span>}
        {confirmed && (
          <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-ptGreen-600">
            <BadgeCheck size={14} strokeWidth={2.4} aria-hidden="true" />
            {t('work.tab.confirmed')}
          </span>
        )}
      </span>
      {editLabel && <Pencil size={18} aria-hidden="true" className="mt-0.5 flex-none text-muted" />}
    </>
  );
  const box = 'flex w-full items-start gap-3 rounded-2xl border border-line p-3.5 text-left';
  return (
    <li>
      {editLabel ? (
        <button type="button" aria-label={editLabel} onClick={onEdit} className={cn(box, 'min-h-14 transition hover:bg-slate-50')}>
          {body}
        </button>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

/* ---------- add or change a job ---------- */

function JobSheet({ entry, onClose }: { entry: WorkEntry | 'new' | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={entry !== null} onClose={onClose} title={entry === 'new' || entry === null ? t('work.job.addTitle') : t('work.job.editTitle')}>
      {/* The form is rebuilt for each job, so a half-typed job never moves into another one. */}
      {entry && <JobForm key={entry === 'new' ? 'new' : entry.id} entry={entry === 'new' ? null : entry} onClose={onClose} />}
    </Sheet>
  );
}

function JobForm({ entry, onClose }: { entry: WorkEntry | null; onClose: () => void }) {
  const { t } = useTranslation();
  const save = useSaveWork();
  const remove = useRemoveWork();
  const [title, setTitle] = useState(entry?.title ?? '');
  const [employer, setEmployer] = useState(entry?.employer ?? '');
  const [city, setCity] = useState(entry?.city ?? '');
  const [from, setFrom] = useState(entry?.startMonth ?? '');
  const [until, setUntil] = useState(entry?.endMonth ?? '');
  const [still, setStill] = useState(entry ? entry.endMonth === null : false);
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);

  const errors = {
    title: title.trim().length < 2 ? t('work.job.errors.title') : null,
    employer: employer.trim().length < 2 ? t('work.job.errors.employer') : null,
    from: MONTH.test(from) ? null : t('work.job.errors.from'),
    until: still ? null : !MONTH.test(until) ? t('work.job.errors.untilEmpty') : until < from ? t('work.job.errors.until') : null,
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);

  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || save.isPending) return;
    save.mutate(
      { id: entry?.id ?? null, body: { title: title.trim(), employer: employer.trim(), city: city.trim(), startMonth: from, endMonth: still ? null : until } },
      {
        onSuccess: () => {
          toast.show(t('work.job.saved'));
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
        submit();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {entry ? t('work.job.editTitle') : t('work.job.addTitle')}
      </h2>
      <Field label={t('work.job.title')} error={shown('title')} hint={t('work.job.titleExample')}>
        {(p) => <input {...p} value={title} maxLength={60} autoComplete="off" onChange={(e) => setTitle(e.target.value)} className={FIELD} />}
      </Field>
      <Field label={t('work.job.employer')} error={shown('employer')} hint={t('work.job.employerExample')}>
        {(p) => <input {...p} value={employer} maxLength={60} autoComplete="off" onChange={(e) => setEmployer(e.target.value)} className={FIELD} />}
      </Field>
      <Field label={t('work.job.city')}>{(p) => <input {...p} value={city} maxLength={40} autoComplete="off" onChange={(e) => setCity(e.target.value)} className={FIELD} />}</Field>
      <div className="flex gap-2.5">
        <Field label={t('work.job.from')} error={shown('from')} className="min-w-0 flex-1">
          {(p) => <input {...p} type="month" placeholder="YYYY-MM" value={from} onChange={(e) => setFrom(e.target.value)} className={FIELD} />}
        </Field>
        {!still && (
          <Field label={t('work.job.until')} error={shown('until')} className="min-w-0 flex-1">
            {(p) => <input {...p} type="month" placeholder="YYYY-MM" value={until} onChange={(e) => setUntil(e.target.value)} className={FIELD} />}
          </Field>
        )}
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span className="text-sm font-bold text-ink">{t('work.job.stillHere')}</span>
        <Switch checked={still} onChange={setStill} label={t('work.job.stillHere')} />
      </div>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('work.job.privacy')}</p>
      <Button type="submit" size="lg" full loading={save.isPending}>
        {t('work.job.save')}
      </Button>
      {entry && (
        <Button variant="ghost" full className="text-ptRed-600 hover:bg-ptRed-50" onClick={() => setAsking(true)}>
          {t('work.job.remove')}
        </Button>
      )}
      {entry && (
        <ConfirmSheet
          open={asking}
          onClose={() => setAsking(false)}
          title={t('work.job.removeTitle')}
          body={t('work.job.removeBody')}
          confirm={t('work.job.removeYes')}
          danger
          busy={remove.isPending}
          onConfirm={() =>
            remove.mutate(entry.id, {
              onSuccess: () => {
                setAsking(false);
                toast.show(t('work.job.removed'));
                onClose();
              },
              onError: (e) => {
                setAsking(false);
                toast.error(errorText(e));
              },
            })
          }
        />
      )}
    </form>
  );
}

/* ---------- add or change a course or licence ---------- */

function CourseSheet({ entry, onClose }: { entry: Training | 'new' | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={entry !== null} onClose={onClose} title={entry === 'new' || entry === null ? t('work.course.addTitle') : t('work.course.editTitle')}>
      {entry && <CourseForm key={entry === 'new' ? 'new' : entry.id} entry={entry === 'new' ? null : entry} onClose={onClose} />}
    </Sheet>
  );
}

function CourseForm({ entry, onClose }: { entry: Training | null; onClose: () => void }) {
  const { t } = useTranslation();
  const save = useSaveTraining();
  const remove = useRemoveTraining();
  const [kind, setKind] = useState<Training['kind']>(entry?.kind ?? 'training');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [issuer, setIssuer] = useState(entry?.issuer ?? '');
  const [year, setYear] = useState(entry?.year ? String(entry.year) : '');
  const [validUntil, setValidUntil] = useState(entry?.validUntil ?? '');
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);

  const yearNumber = year.trim() === '' ? null : Number(year);
  const errors = {
    title: title.trim().length < 2 ? t('work.course.errors.title') : null,
    year: yearNumber !== null && (!Number.isInteger(yearNumber) || yearNumber < 1970 || yearNumber > 2100) ? t('work.course.errors.year') : null,
  };
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);

  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean) || save.isPending) return;
    save.mutate(
      { id: entry?.id ?? null, body: { kind, title: title.trim(), issuer: issuer.trim(), year: yearNumber, validUntil: DAY.test(validUntil) ? validUntil : null } },
      {
        onSuccess: () => {
          toast.show(t('work.course.saved'));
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
        submit();
      }}
      className="flex flex-col gap-3.5"
    >
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {entry ? t('work.course.editTitle') : t('work.course.addTitle')}
      </h2>
      <div role="group" aria-label={t('work.course.kind')} className="flex gap-2">
        {(['training', 'licence'] as const).map((k) => (
          <Chip key={k} selected={kind === k} onSelect={() => setKind(k)} className="flex-1">
            {t(`work.tab.kind.${k}`)}
          </Chip>
        ))}
      </div>
      <Field label={t('work.course.title')} error={shown('title')} hint={t('work.course.titleExample')}>
        {(p) => <input {...p} value={title} maxLength={60} autoComplete="off" onChange={(e) => setTitle(e.target.value)} className={FIELD} />}
      </Field>
      <Field label={t('work.course.issuer')} hint={t('work.course.issuerExample')}>
        {(p) => <input {...p} value={issuer} maxLength={60} autoComplete="off" onChange={(e) => setIssuer(e.target.value)} className={FIELD} />}
      </Field>
      <div className="flex gap-2.5">
        <Field label={t('work.course.year')} error={shown('year')} className="min-w-0 flex-1">
          {(p) => <input {...p} inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} className={FIELD} />}
        </Field>
        <Field label={t('work.course.validUntil')} className="min-w-0 flex-1">
          {(p) => <input {...p} type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={FIELD} />}
        </Field>
      </div>
      <Button type="submit" size="lg" full loading={save.isPending}>
        {t('work.course.save')}
      </Button>
      {entry && (
        <Button variant="ghost" full className="text-ptRed-600 hover:bg-ptRed-50" onClick={() => setAsking(true)}>
          {t('work.course.remove')}
        </Button>
      )}
      {entry && (
        <ConfirmSheet
          open={asking}
          onClose={() => setAsking(false)}
          title={t('work.course.removeTitle')}
          body={t('work.course.removeBody')}
          confirm={t('work.course.removeYes')}
          danger
          busy={remove.isPending}
          onConfirm={() =>
            remove.mutate(entry.id, {
              onSuccess: () => {
                setAsking(false);
                toast.show(t('work.course.removed'));
                onClose();
              },
              onError: (e) => {
                setAsking(false);
                toast.error(errorText(e));
              },
            })
          }
        />
      )}
    </form>
  );
}
