import type { StaffItemKind, StaffSession } from '@banglarmokh/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Screen } from '@/components/layout/Screen';
import { Field, FIELD } from '@/components/market/Field';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { staffApi } from '@/lib/api/endpoints';
import { staffKeys, type StaffAuth } from '@/lib/api/hooks/staff';
import { ApiError } from '@/lib/api/http';
import { useNoIndex } from '@/lib/no-index';
import { StaffItem } from './StaffItem';
import { StaffLog, StaffQueue, StaffTeam } from './StaffLists';
import { STAFF } from './text';

/** After this long without a tap or a key the team member is logged out (on the server too), because photos of papers may be on the screen. */
export const IDLE_MS = 15 * 60_000;

/**
 * The screen of the people who check papers (/staff). It is not linked from anywhere in the app: the team types the address.
 * Its own login (a long password AND the 6 digits of an authenticator app) gives a token that lives only in this component's memory,
 * so a reload, a closed tab or a log out leaves nothing behind. The token works only on the /staff routes of the server.
 */
export function StaffScreen() {
  useNoIndex(STAFF.title);
  const qc = useQueryClient();
  const [session, setSession] = useState<StaffSession | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** The session is over (the server said so, or the time is up): forget everything, no call to the server. */
  const expire = useCallback(() => {
    setSession(null);
    setNotice(STAFF.login.ended);
    qc.removeQueries({ queryKey: staffKeys.all });
  }, [qc]);

  /** The person leaves: the server forgets the token, and so does the screen. */
  const leave = useCallback(
    (why: string | null) => {
      const token = session?.token;
      setSession(null);
      setNotice(why);
      qc.removeQueries({ queryKey: staffKeys.all });
      if (token) void staffApi.logout(token).catch(() => undefined);
    },
    [qc, session],
  );

  // The session also ends on the day and time the server gave, even if the person is not tapping anything.
  const expiresAt = session?.expiresAt;
  useEffect(() => {
    if (!expiresAt) return undefined;
    const wait = Date.parse(expiresAt) - Date.now();
    if (wait <= 0) {
      expire();
      return undefined;
    }
    const timer = window.setTimeout(expire, Math.min(wait, 2 ** 31 - 1));
    return () => window.clearTimeout(timer);
  }, [expiresAt, expire]);

  if (!session) return <StaffLogin notice={notice} onDone={setSession} />;
  return <StaffHome key={session.token} session={session} auth={{ token: session.token, expire }} onLeave={leave} />;
}

/* ---------- login ---------- */

function StaffLogin({ notice, onDone }: { notice: string | null; onDone: (session: StaffSession) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    if (username.trim().length < 3 || password.length < 8 || !/^\d{6}$/.test(code)) {
      setProblem(STAFF.login.fill);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      onDone(await staffApi.login({ username: username.trim(), password, code }));
    } catch (e) {
      // A failed try empties the password and the code. The same sentence is shown for every wrong answer.
      setPassword('');
      setCode('');
      if (e instanceof ApiError && e.status === 429) setProblem(STAFF.login.tooMany);
      else if (e instanceof ApiError && e.status >= 500) setProblem(STAFF.login.server);
      else if (e instanceof ApiError && e.status !== 0) setProblem(STAFF.login.wrong);
      else setProblem(STAFF.login.network);
      setBusy(false);
    }
  };

  return (
    <Screen className="bg-page">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8 pt-8">
        <h1 className="m-0 text-[24px] font-extrabold leading-snug text-ink">{STAFF.title}</h1>
        <p className="m-0 text-sm leading-[21px] text-muted">{STAFF.login.intro}</p>
        {notice && <Note icon="circle-info">{notice}</Note>}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="flex flex-col gap-3.5"
        >
          <Field label={STAFF.login.username}>
            {(p) => <input {...p} value={username} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={40} onChange={(e) => setUsername(e.target.value)} className={FIELD} />}
          </Field>
          <Field label={STAFF.login.password}>
            {(p) => <input {...p} type="password" value={password} autoComplete="current-password" maxLength={200} onChange={(e) => setPassword(e.target.value)} className={FIELD} />}
          </Field>
          <Field label={STAFF.login.code} hint={STAFF.login.codeHint}>
            {(p) => (
              <input {...p} value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className={FIELD} />
            )}
          </Field>
          {problem && (
            <p role="alert" className="m-0 text-sm font-semibold text-ptRed-600">
              {problem}
            </p>
          )}
          <Button type="submit" size="lg" full loading={busy}>
            {STAFF.login.submit}
          </Button>
        </form>
      </main>
    </Screen>
  );
}

/* ---------- after login ---------- */

type Tab = 'queue' | 'log' | 'team';

function StaffHome({ session, auth, onLeave }: { session: StaffSession; auth: StaffAuth; onLeave: (why: string | null) => void }) {
  const admin = session.role === 'admin';
  const [tab, setTab] = useState<Tab>('queue');
  const [open, setOpen] = useState<{ kind: StaffItemKind; id: string } | null>(null);

  // Nothing happens for 15 minutes: log out, on the server too.
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(() => {
    let timer = window.setTimeout(() => leave.current(STAFF.login.idle), IDLE_MS);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => leave.current(STAFF.login.idle), IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const name of events) window.addEventListener(name, reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, reset);
    };
  }, []);

  return (
    <Screen className="bg-page">
      <header className="flex flex-none items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <h1 className="m-0 truncate text-base font-extrabold text-slate-900">{STAFF.title}</h1>
          <p className="m-0 truncate text-xs font-semibold text-slate-600">
            {session.name} · {admin ? STAFF.home.admin : STAFF.home.checker}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onLeave(null)}>
          {STAFF.home.logout}
        </Button>
      </header>
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-4">
        {open ? (
          <StaffItem key={`${open.kind}:${open.id}`} auth={auth} admin={admin} kind={open.kind} id={open.id} onBack={() => setOpen(null)} />
        ) : (
          <>
            {admin && (
              <div role="group" aria-label="Part of the screen" className="flex gap-2">
                {(['queue', 'log', 'team'] as const).map((t) => (
                  <Chip key={t} selected={tab === t} onSelect={() => setTab(t)} className="flex-1">
                    {STAFF.home[t]}
                  </Chip>
                ))}
              </div>
            )}
            {tab === 'queue' && <StaffQueue auth={auth} onOpen={(kind, id) => setOpen({ kind, id })} />}
            {admin && tab === 'log' && <StaffLog auth={auth} onOpen={(kind, id) => setOpen({ kind, id })} />}
            {admin && tab === 'team' && <StaffTeam auth={auth} />}
          </>
        )}
      </main>
    </Screen>
  );
}
