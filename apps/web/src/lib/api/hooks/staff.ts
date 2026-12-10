import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StaffDecisionBody, StaffItemKind, StaffRevokeBody } from '@banglarmokh/contracts';
import { staffApi } from '../endpoints';
import { ApiError } from '../http';

/**
 * What every call of the staff screen needs: the token of the team (kept in memory only, never in storage) and what to do when the
 * server says that it is over. The staff token is never the login of a person, and a 401 here never logs a person out.
 */
export interface StaffAuth {
  token: string;
  expire: () => void;
}

async function guard<T>(auth: StaffAuth, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) auth.expire();
    throw e;
  }
}

export const staffKeys = {
  all: ['staff'] as const,
  queue: ['staff', 'queue'] as const,
  items: ['staff', 'item'] as const,
  item: (kind: StaffItemKind, id: string) => ['staff', 'item', kind, id] as const,
  audit: ['staff', 'audit'] as const,
  team: ['staff', 'team'] as const,
};

/** Nothing of the staff screen is kept in the cache after its screen is left (gcTime 0). */
export function useStaffQueue(auth: StaffAuth) {
  return useQuery({ queryKey: staffKeys.queue, queryFn: () => guard(auth, () => staffApi.queue(auth.token)), gcTime: 0, refetchInterval: 60_000 });
}

/** Opening an item is written in the log, so it is asked once, and not again when the window gets focus or the network comes back. */
export function useStaffItem(auth: StaffAuth, kind: StaffItemKind, id: string) {
  return useQuery({
    queryKey: staffKeys.item(kind, id),
    queryFn: () => guard(auth, () => staffApi.item(auth.token, kind, id)),
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

/** One look at one photo. It is a button press (never an effect), because every look is written in the log. */
export function useStaffFile(auth: StaffAuth, kind: StaffItemKind, id: string) {
  return useMutation({ mutationFn: (fileId: string) => guard(auth, () => staffApi.file(auth.token, kind, id, fileId)) });
}

export function useStaffDecide(auth: StaffAuth) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, body }: { kind: StaffItemKind; id: string; body: StaffDecisionBody }) => guard(auth, () => staffApi.decide(auth.token, kind, id, body)),
    onSuccess: () => {
      qc.removeQueries({ queryKey: staffKeys.items });
      void qc.invalidateQueries({ queryKey: staffKeys.queue });
      void qc.invalidateQueries({ queryKey: staffKeys.audit });
    },
  });
}

export function useStaffRevoke(auth: StaffAuth) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, body }: { kind: StaffItemKind; id: string; body: StaffRevokeBody }) => guard(auth, () => staffApi.revoke(auth.token, kind, id, body)),
    onSuccess: () => {
      qc.removeQueries({ queryKey: staffKeys.items });
      void qc.invalidateQueries({ queryKey: staffKeys.queue });
      void qc.invalidateQueries({ queryKey: staffKeys.audit });
    },
  });
}

export function useStaffAudit(auth: StaffAuth, enabled: boolean) {
  return useQuery({ queryKey: staffKeys.audit, queryFn: () => guard(auth, () => staffApi.audit(auth.token)), enabled, gcTime: 0 });
}

export function useStaffTeam(auth: StaffAuth, enabled: boolean) {
  return useQuery({ queryKey: staffKeys.team, queryFn: () => guard(auth, () => staffApi.team(auth.token)), enabled, gcTime: 0 });
}
