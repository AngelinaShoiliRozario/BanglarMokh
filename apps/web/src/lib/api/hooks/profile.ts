import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateCvLinkBody, CvLang, TrainingBody, WorkEntryBody } from '@banglarmokh/contracts';
import { profileApi, publicApi } from '../endpoints';

export const profileKeys = {
  features: ['features'] as const,
  myWork: ['work', 'me'] as const,
  workOf: (id: string) => ['work', id] as const,
  cvDocument: (lang: CvLang, photo: boolean, tick: boolean) => ['cv-document', lang, photo, tick] as const,
  cvLinks: ['cv-links'] as const,
  publicCv: (token: string) => ['public-cv', token] as const,
  trust: (code: string) => ['public-trust', code] as const,
};

/** Which switches are on (ID checks, private papers, company checks, references). Asked once; the server decides. */
export function useFeatures() {
  return useQuery({ queryKey: profileKeys.features, queryFn: () => profileApi.features(), staleTime: 10 * 60_000 });
}

/** The work card of a person. For yourself it comes with everything, for others the server filters it. */
export function useWorkCard(userId: string | undefined, isMe: boolean, enabled = true) {
  return useQuery({
    queryKey: isMe ? profileKeys.myWork : profileKeys.workOf(userId ?? ''),
    queryFn: () => (isMe ? profileApi.myWork() : profileApi.workOf(userId ?? '')),
    enabled: !!userId && enabled,
  });
}

/** Anything that changes the work card also changes the CV paper, so both lists are refreshed. */
function useAfterWorkChange() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['work'] });
    void qc.invalidateQueries({ queryKey: ['cv-document'] });
  };
}

export function useSaveWork() {
  const done = useAfterWorkChange();
  return useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: WorkEntryBody }) => (id ? profileApi.updateWork(id, body) : profileApi.addWork(body)),
    onSuccess: done,
  });
}

export function useRemoveWork() {
  const done = useAfterWorkChange();
  return useMutation({ mutationFn: (id: string) => profileApi.removeWork(id), onSuccess: done });
}

export function useSaveTraining() {
  const done = useAfterWorkChange();
  return useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: TrainingBody }) => (id ? profileApi.updateTraining(id, body) : profileApi.addTraining(body)),
    onSuccess: done,
  });
}

export function useRemoveTraining() {
  const done = useAfterWorkChange();
  return useMutation({ mutationFn: (id: string) => profileApi.removeTraining(id), onSuccess: done });
}

/** The paper for the preview. A new request only when language, photo or tick changes. */
export function useCvDocument(lang: CvLang, photo: boolean, tick: boolean) {
  return useQuery({
    queryKey: profileKeys.cvDocument(lang, photo, tick),
    queryFn: () => profileApi.cvDocument({ lang, photo, tick }),
    // The preview must follow what the person just typed in the profile.
    staleTime: 0,
  });
}

export function useCvLinks() {
  return useQuery({ queryKey: profileKeys.cvLinks, queryFn: () => profileApi.cvLinks() });
}

export function useCreateCvLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCvLinkBody) => profileApi.createCvLink(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: profileKeys.cvLinks }),
  });
}

export function useStopCvLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => profileApi.stopCvLink(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: profileKeys.cvLinks }),
  });
}

export function useResetTrustCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => profileApi.resetTrustCode(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cv-document'] }),
  });
}

/** The page a private link opens. No login. A wrong or old link is a plain 404 (not retried: see the query client). */
export function usePublicCv(token: string | undefined) {
  return useQuery({
    queryKey: profileKeys.publicCv(token ?? ''),
    queryFn: () => publicApi.cv(token ?? ''),
    enabled: !!token,
    // Each load counts as one "open" on the server, so do not reload by itself when the tab gets focus again.
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** The page the QR on a CV opens. No login. */
export function useTrustPage(code: string | undefined) {
  return useQuery({
    queryKey: profileKeys.trust(code ?? ''),
    queryFn: () => publicApi.trust(code ?? ''),
    enabled: !!code,
    refetchOnWindowFocus: false,
  });
}
