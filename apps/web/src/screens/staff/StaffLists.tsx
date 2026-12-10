import type { StaffItemKind } from '@banglarmokh/contracts';
import { staffItemKindSchema } from '@banglarmokh/contracts';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { ErrorState, Loading } from '@/components/ui/States';
import { useStaffAudit, useStaffQueue, useStaffTeam, type StaffAuth } from '@/lib/api/hooks/staff';
import { StatusChip } from '../trust/TrustCard';
import { fill, label, stamp, STAFF } from './text';

/** The list of what waits for a decision. A checker sees only this, and only what is still pending. */
export function StaffQueue({ auth, onOpen }: { auth: StaffAuth; onOpen: (kind: StaffItemKind, id: string) => void }) {
  const queue = useStaffQueue(auth);
  return (
    <section aria-label={STAFF.queue.title} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-base font-extrabold text-ink">{STAFF.queue.title}</h2>
        <Button variant="soft" size="sm" icon={<RefreshCw size={16} aria-hidden="true" />} loading={queue.isFetching && !queue.isPending} onClick={() => void queue.refetch()}>
          {STAFF.queue.refresh}
        </Button>
      </div>
      {queue.isPending && <Loading className="py-6" />}
      {queue.isError && <ErrorState error={queue.error} onRetry={() => void queue.refetch()} />}
      {queue.isSuccess && queue.data.items.length === 0 && <p className="m-0 text-sm font-semibold text-muted-2">{STAFF.queue.empty}</p>}
      {queue.isSuccess && queue.data.items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {queue.data.items.map((item) => (
            <li key={`${item.kind}:${item.id}`}>
              <button
                type="button"
                onClick={() => onOpen(item.kind, item.id)}
                aria-label={`${STAFF.queue.open}: ${label(STAFF.what, item.what)} – ${item.subject}`}
                className="flex min-h-14 w-full flex-col items-start gap-1 rounded-2xl bg-white p-3.5 text-left shadow-sm transition hover:bg-slate-50"
              >
                <span className="text-[15px] font-extrabold text-ink">{label(STAFF.what, item.what)}</span>
                <span className="break-words text-sm font-semibold text-muted">{item.subject}</span>
                <span className="text-xs font-semibold text-muted-2">{fill(STAFF.queue.sent, { when: stamp(item.submittedAt) })}</span>
                {item.warnings.map((w) => (
                  <StatusChip key={w} tone="wait">
                    {label(STAFF.warning, w)}
                  </StatusChip>
                ))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What the team looked at and decided (admin only). An entry about an item can open the item, to take a tick back. */
export function StaffLog({ auth, onOpen }: { auth: StaffAuth; onOpen: (kind: StaffItemKind, id: string) => void }) {
  const audit = useStaffAudit(auth, true);
  return (
    <section aria-label={STAFF.log.title} className="flex flex-col gap-3">
      <h2 className="m-0 text-base font-extrabold text-ink">{STAFF.log.title}</h2>
      {audit.isPending && <Loading className="py-6" />}
      {audit.isError && <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />}
      {audit.isSuccess && audit.data.items.length === 0 && <p className="m-0 text-sm font-semibold text-muted-2">{STAFF.log.empty}</p>}
      {audit.isSuccess && audit.data.items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {audit.data.items.map((entry, index) => {
            const kind = staffItemKindSchema.safeParse(entry.subjectType);
            return (
              <li key={`${entry.at}:${index}`} className="flex flex-col gap-1 rounded-2xl bg-white p-3 shadow-sm">
                <span className="text-[13px] font-extrabold text-ink">{label(STAFF.action, entry.action)}</span>
                <span className="text-xs font-semibold text-muted">
                  {entry.staff} · {stamp(entry.at)}
                </span>
                <span className="break-all text-xs text-muted-2">
                  {label(STAFF.subject, entry.subjectType)} · {entry.subjectId.slice(0, 8)}
                </span>
                {kind.success && (
                  <Button variant="soft" size="sm" className="self-start" aria-label={`${STAFF.log.open}: ${entry.subjectId.slice(0, 8)}`} onClick={() => onOpen(kind.data, entry.subjectId)}>
                    {STAFF.log.open}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The accounts of the team (admin only). It is read every month, so an account that is not needed any more is turned off. */
export function StaffTeam({ auth }: { auth: StaffAuth }) {
  const team = useStaffTeam(auth, true);
  return (
    <section aria-label={STAFF.team.title} className="flex flex-col gap-3">
      <h2 className="m-0 text-base font-extrabold text-ink">{STAFF.team.title}</h2>
      <Note icon="circle-info">{STAFF.team.note}</Note>
      {team.isPending && <Loading className="py-6" />}
      {team.isError && <ErrorState error={team.error} onRetry={() => void team.refetch()} />}
      {team.isSuccess && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {team.data.items.map((member) => (
            <li key={member.username} className="flex flex-col gap-1 rounded-2xl bg-white p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-extrabold text-ink">{member.username}</span>
                <StatusChip tone="plain">{member.role === 'admin' ? STAFF.home.admin : STAFF.home.checker}</StatusChip>
                {member.disabled && <StatusChip tone="bad">{STAFF.team.off}</StatusChip>}
              </div>
              <span className="text-xs font-semibold text-muted-2">Last login: {member.lastLoginAt ? stamp(member.lastLoginAt) : STAFF.team.never}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
