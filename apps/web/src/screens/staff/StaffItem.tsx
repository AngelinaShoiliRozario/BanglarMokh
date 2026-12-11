import type { StaffDetail, StaffItemKind } from '@banglarmokh/contracts';
import { useEffect, useRef, useState } from 'react';
import { AREA, Field, FIELD } from '@/components/market/Field';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useStaffDecide, useStaffFile, useStaffItem, useStaffRevoke, type StaffAuth } from '@/lib/api/hooks/staff';
import { ApiError } from '@/lib/api/http';
import { todayDay } from '@/lib/work';
import { StatusChip } from '../trust/TrustCard';
import { dayOnly, fill, label, stamp, STAFF } from './text';

interface Props {
  auth: StaffAuth;
  admin: boolean;
  kind: StaffItemKind;
  id: string;
  onBack: () => void;
}

/** One item of the list: what the person sent, the photos (each opened by a tap), and the decision. */
export function StaffItem({ auth, admin, kind, id, onBack }: Props) {
  const item = useStaffItem(auth, kind, id);
  return (
    <div className="flex flex-col gap-3.5">
      <Button variant="ghost" size="sm" className="-ml-3 self-start" onClick={onBack}>
        ← {STAFF.item.back}
      </Button>
      {item.isPending && <Loading className="py-8" />}
      {item.isError && <ErrorState error={item.error} onRetry={() => void item.refetch()} />}
      {item.data && <Detail auth={auth} admin={admin} detail={item.data} onBack={onBack} />}
    </div>
  );
}

/** A tick that is given can be taken back. A person's tick is "approved", a company check is "ok". */
const revocable = (d: StaffDetail) => (d.kind === 'verification' && d.status === 'approved') || (d.kind === 'company_check' && d.status === 'ok');
/** A decision can be made while the request waits. A suspended page waits for an admin. */
const actionable = (d: StaffDetail) => d.status === 'pending' || d.kind === 'suspension';
/** The last day of the paper must be written by the checker for these. */
const needsDay = (d: StaffDetail) => d.what === 'work_ready' || d.what === 'tax' || d.what === 'social_security';

function Detail({ auth, admin, detail: d, onBack }: { auth: StaffAuth; admin: boolean; detail: StaffDetail; onBack: () => void }) {
  return (
    <>
      <header className="flex flex-col gap-0.5">
        <h2 className="m-0 text-lg font-extrabold leading-snug text-ink">{label(STAFF.what, d.what)}</h2>
        <p className="m-0 break-words text-sm font-semibold text-muted">{d.subject.name}</p>
      </header>

      {d.warnings.map((w) => (
        <Note key={w} icon="triangle-exclamation">
          {label(STAFF.warning, w)}
        </Note>
      ))}

      <section aria-label="Facts" className="rounded-2xl bg-white p-3.5 shadow-sm">
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          <dt className="font-bold text-muted-2">{STAFF.item.status}</dt>
          <dd className="m-0 font-semibold text-ink">{d.status}</dd>
          <dt className="font-bold text-muted-2">{STAFF.item.sent}</dt>
          <dd className="m-0 font-semibold text-ink">{stamp(d.submittedAt)}</dd>
          {d.last3 && (
            <>
              <dt className="font-bold text-muted-2">{STAFF.item.lastDigits}</dt>
              <dd className="m-0 font-semibold text-ink">{d.last3}</dd>
            </>
          )}
          {d.reference && (
            <>
              <dt className="font-bold text-muted-2">{label(STAFF.reference, d.what)}</dt>
              {/* Text the person typed. It is shown as plain text only. */}
              <dd className="m-0 break-words font-semibold text-ink">{d.reference}</dd>
            </>
          )}
        </dl>
      </section>

      {d.accessCode && (
        <section aria-label={STAFF.item.accessCode} className="rounded-2xl bg-white p-3.5 shadow-sm">
          <h3 className="m-0 text-sm font-extrabold text-ink">{STAFF.item.accessCode}</h3>
          <p className="m-0 mt-1 select-all break-all font-mono text-base font-bold text-ink">{d.accessCode}</p>
          <p className="m-0 mt-1 text-xs text-muted-2">{STAFF.item.accessCodeNote}</p>
        </section>
      )}

      {d.papers.length > 0 && (
        <section aria-label={STAFF.item.papers} className="rounded-2xl bg-white p-3.5 shadow-sm">
          <h3 className="m-0 mb-1.5 text-sm font-extrabold text-ink">{STAFF.item.papers}</h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] font-semibold text-ink">
            {d.papers.map((p) => (
              <li key={p.kind}>
                {p.kind}
                {p.last3 ? ` · …${p.last3}` : ''} · {p.validUntil ? fill(STAFF.item.permitEnds, { day: dayOnly(p.validUntil) }) : STAFF.item.noEnd}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Photos auth={auth} kind={d.kind} id={d.id} files={d.files} />

      {actionable(d) && <DecisionForm key={d.id} auth={auth} detail={d} onDone={onBack} />}
      {admin && revocable(d) && <RevokeButton auth={auth} detail={d} onDone={onBack} />}
    </>
  );
}

/* ---------- the photos ---------- */

/**
 * A photo is fetched only when the checker taps "Show photo", because every look is written in the log. The picture has the name
 * of the checker and the day drawn on it by the server. The address of the picture lives in memory and is given back when it is
 * hidden and when this screen is left.
 */
function Photos({ auth, kind, id, files }: { auth: StaffAuth; kind: StaffItemKind; id: string; files: StaffDetail['files'] }) {
  const file = useStaffFile(auth, kind, id);
  const [shown, setShown] = useState<Record<string, string>>({});
  const held = useRef<Record<string, string>>({});
  useEffect(() => {
    const addresses = held.current;
    return () => {
      for (const url of Object.values(addresses)) URL.revokeObjectURL(url);
    };
  }, []);

  const show = (fileId: string) => {
    if (file.isPending) return;
    file.mutate(fileId, {
      onSuccess: (blob) => {
        const url = URL.createObjectURL(blob);
        held.current[fileId] = url;
        setShown((before) => ({ ...before, [fileId]: url }));
      },
      onError: (e) => toast.error(e instanceof ApiError ? e.message : STAFF.login.network),
    });
  };
  const hide = (fileId: string) => {
    const url = held.current[fileId];
    if (url) URL.revokeObjectURL(url);
    delete held.current[fileId];
    setShown((before) => {
      const next = { ...before };
      delete next[fileId];
      return next;
    });
  };

  return (
    <section aria-label={STAFF.item.photos} className="flex flex-col gap-2.5">
      <h3 className="m-0 text-sm font-extrabold text-ink">{STAFF.item.photos}</h3>
      {files.length === 0 && <p className="m-0 text-sm font-semibold text-muted-2">{STAFF.item.noPhotos}</p>}
      {files.map((f) => {
        const name = label(STAFF.file, f.label);
        const url = shown[f.id];
        return (
          <div key={f.id} className="flex flex-col gap-2 rounded-2xl bg-white p-3.5 shadow-sm">
            <p className="m-0 text-sm font-bold text-ink">{name}</p>
            {url ? (
              <>
                <img src={url} alt={name} draggable={false} onContextMenu={(e) => e.preventDefault()} className="max-h-[70vh] w-full select-none rounded-xl border border-line bg-field object-contain" />
                <p className="m-0 text-xs text-muted-2">{STAFF.item.shown}</p>
                <Button variant="soft" size="md" className="self-start" aria-label={`${STAFF.item.hide}: ${name}`} onClick={() => hide(f.id)}>
                  {STAFF.item.hide}
                </Button>
              </>
            ) : (
              <Button variant="soft" size="md" className="self-start" loading={file.isPending && file.variables === f.id} aria-label={`${STAFF.item.show}: ${name}`} onClick={() => show(f.id)}>
                {STAFF.item.show}
              </Button>
            )}
          </div>
        );
      })}
    </section>
  );
}

/* ---------- the decision ---------- */

type Choice = 'approve' | 'reject';

function DecisionForm({ auth, detail: d, onDone }: { auth: StaffAuth; detail: StaffDetail; onDone: () => void }) {
  const decide = useStaffDecide(auth);
  const suspension = d.kind === 'suspension';
  const dayNeeded = needsDay(d);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [day, setDay] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);

  const errors = {
    day: choice === 'approve' && dayNeeded && !/^\d{4}-\d{2}-\d{2}$/.test(day) ? STAFF.item.errors.day : null,
    reason: choice === 'reject' && !suspension && note.trim().length < 3 ? STAFF.item.errors.reason : null,
  };

  const save = () => {
    setTried(true);
    setProblem(null);
    if (!choice || errors.day || errors.reason || decide.isPending) return;
    decide.mutate(
      { kind: d.kind, id: d.id, body: { decision: choice, validUntil: choice === 'approve' && dayNeeded ? day : undefined, note: choice === 'reject' && !suspension ? note.trim() : '' } },
      {
        onSuccess: () => {
          toast.show(STAFF.item.saved);
          onDone();
        },
        onError: (e) => {
          if (e instanceof ApiError && e.status === 409) setTaken(true);
          else setProblem(e instanceof ApiError ? e.message : STAFF.login.network);
        },
      },
    );
  };

  if (taken) {
    return (
      <section aria-label={STAFF.item.decision} className="flex flex-col gap-2.5 rounded-2xl bg-white p-3.5 shadow-sm">
        <p role="alert" className="m-0 text-sm font-semibold text-ptRed-600">
          {STAFF.item.taken}
        </p>
        <Button variant="soft" onClick={onDone}>
          {STAFF.item.back}
        </Button>
      </section>
    );
  }

  const yes = suspension ? STAFF.item.reinstate : STAFF.item.approve;
  const no = suspension ? STAFF.item.keep : STAFF.item.refuse;

  return (
    <form
      noValidate
      aria-label={STAFF.item.decision}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-3 rounded-2xl bg-white p-3.5 shadow-sm"
    >
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 p-0 text-sm font-extrabold text-ink">{STAFF.item.decision}</legend>
        {(
          [
            ['approve', yes],
            ['reject', no],
          ] as const
        ).map(([value, text]) => (
          <label key={value} className="flex min-h-12 items-center gap-3 rounded-2xl border border-line px-3 text-[15px] font-extrabold text-ink">
            <input type="radio" name="decision" value={value} checked={choice === value} onChange={() => setChoice(value)} className="h-5 w-5 flex-none accent-brand" />
            <span>{text}</span>
          </label>
        ))}
      </fieldset>
      {tried && !choice && (
        <p role="alert" className="m-0 text-xs font-semibold text-ptRed-600">
          {yes} / {no}
        </p>
      )}

      {choice === 'approve' && dayNeeded && (
        <Field label={STAFF.item.day} hint={STAFF.item.dayHint} error={tried ? errors.day : null}>
          {(p) => <input {...p} type="date" min={todayDay()} value={day} onChange={(e) => setDay(e.target.value)} className={FIELD} />}
        </Field>
      )}
      {choice === 'reject' && !suspension && (
        <Field label={STAFF.item.reason} hint={STAFF.item.reasonHint} error={tried ? errors.reason : null}>
          {(p) => <textarea {...p} value={note} maxLength={300} rows={3} onChange={(e) => setNote(e.target.value)} className={AREA} />}
        </Field>
      )}

      {problem && (
        <p role="alert" className="m-0 text-sm font-semibold text-ptRed-600">
          {problem}
        </p>
      )}
      <Button type="submit" size="lg" full loading={decide.isPending} disabled={!choice}>
        {STAFF.item.save}
      </Button>
    </form>
  );
}

/* ---------- take back (admin) ---------- */

function RevokeButton({ auth, detail: d, onDone }: { auth: StaffAuth; detail: StaffDetail; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" size="md" className="self-start" onClick={() => setOpen(true)}>
        {STAFF.item.revoke}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={STAFF.item.revokeTitle}>
        {open && <RevokeForm auth={auth} detail={d} onDone={onDone} />}
      </Sheet>
    </>
  );
}

function RevokeForm({ auth, detail: d, onDone }: { auth: StaffAuth; detail: StaffDetail; onDone: () => void }) {
  const revoke = useStaffRevoke(auth);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const bad = note.trim().length < 5;

  const send = () => {
    setTried(true);
    setProblem(null);
    if (bad || revoke.isPending) return;
    revoke.mutate(
      { kind: d.kind, id: d.id, body: { note: note.trim() } },
      {
        onSuccess: () => {
          toast.show(STAFF.item.revoked);
          onDone();
        },
        onError: (e) => setProblem(e instanceof ApiError ? e.message : STAFF.login.network),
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
        {STAFF.item.revokeTitle}
      </h2>
      <p className="m-0 text-sm leading-[21px] text-muted">{STAFF.item.revokeBody}</p>
      <StatusChip tone="plain">
        {label(STAFF.what, d.what)} · {d.subject.name}
      </StatusChip>
      <Field label={STAFF.item.revokeNote} error={tried && bad ? STAFF.item.errors.revoke : null}>
        {(p) => <textarea {...p} value={note} maxLength={300} rows={3} onChange={(e) => setNote(e.target.value)} className={AREA} />}
      </Field>
      {problem && (
        <p role="alert" className="m-0 text-sm font-semibold text-ptRed-600">
          {problem}
        </p>
      )}
      <Button type="submit" variant="danger" size="lg" full loading={revoke.isPending}>
        {STAFF.item.revokeYes}
      </Button>
    </form>
  );
}
