import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AllowRequestBody,
  AnswerReferenceBody,
  CompanyKind,
  CreateDocumentBody,
  CreateDocumentRequestBody,
  CreateReferenceBody,
  JobRequirements,
  RenewDocumentBody,
  ShareOnApplyBody,
  SubmitCompanyCheckBody,
  SubmitIdBody,
} from '@banglarmokh/contracts';
import { companyTrustApi, publicApi, trustApi } from '../endpoints';
import { useFeatures } from './profile';

export const trustKeys = {
  documents: ['trust', 'documents'] as const,
  requests: ['trust', 'requests'] as const,
  verification: ['trust', 'verification'] as const,
  references: ['trust', 'references'] as const,
  jobRequirements: (jobId: string) => ['trust', 'job-requirements', jobId] as const,
  companyChecks: ['trust', 'company-checks'] as const,
  companyShared: ['trust', 'company-shared'] as const,
  companyAsked: ['trust', 'company-asked'] as const,
  companyTrust: (companyId: string) => ['trust', 'company', companyId] as const,
  reference: (token: string) => ['trust', 'reference', token] as const,
};

/**
 * Which parts are on. While the answer has not arrived every part counts as off, so a screen never flashes a button
 * that the server would refuse. `ready` tells a screen that the answer is here.
 */
export function useTrustFeatures() {
  const q = useFeatures();
  const f = q.data;
  return {
    ready: q.isSuccess,
    loading: q.isPending,
    error: q.error,
    refetch: () => void q.refetch(),
    verification: f?.verification === true,
    privateDocuments: f?.privateDocuments === true,
    companyChecks: f?.companyChecks === true,
    references: f?.references === true,
  };
}

/** What a change of the papers also changes: the list of checks (progress), the requests (what can be shared) and the profile ticks. */
function useAfterPaperChange() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['trust'] });
    void qc.invalidateQueries({ queryKey: ['me'] });
  };
}

/* ---------------- worker: the papers box ---------------- */

export function useDocuments(enabled = true) {
  return useQuery({ queryKey: trustKeys.documents, queryFn: () => trustApi.documents(), enabled });
}

export function useAddDocument() {
  const done = useAfterPaperChange();
  return useMutation({ mutationFn: (body: CreateDocumentBody) => trustApi.addDocument(body), onSuccess: done });
}

export function useRemoveDocument() {
  const done = useAfterPaperChange();
  return useMutation({ mutationFn: (id: string) => trustApi.removeDocument(id), onSuccess: done });
}

export function useRenewDocument() {
  const done = useAfterPaperChange();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: RenewDocumentBody }) => trustApi.renewDocument(id, body), onSuccess: done });
}

/** One photo to the locked store. The answer is only an id (nobody can read the photo back with it). */
export function useUploadPrivateFile() {
  return useMutation({
    mutationFn: ({ purpose, file, onProgress }: { purpose: 'vault' | 'check'; file: Blob; onProgress?: (fraction: number) => void }) => trustApi.uploadPrivateFile(purpose, file, onProgress),
  });
}

/* ---------------- worker: requests from companies ---------------- */

export function useDocumentRequests(enabled = true) {
  return useQuery({ queryKey: trustKeys.requests, queryFn: () => trustApi.requests(), enabled });
}

function useAfterRequestChange() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: trustKeys.requests });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['counters'] });
  };
}

export function useAllowRequest() {
  const done = useAfterRequestChange();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: AllowRequestBody }) => trustApi.allow(id, body), onSuccess: done });
}

export function useDeclineRequest() {
  const done = useAfterRequestChange();
  return useMutation({ mutationFn: (id: string) => trustApi.decline(id), onSuccess: done });
}

export function useStopRequest() {
  const done = useAfterRequestChange();
  return useMutation({ mutationFn: (id: string) => trustApi.stop(id), onSuccess: done });
}

export function useShareOnApply() {
  const done = useAfterRequestChange();
  return useMutation({ mutationFn: (body: ShareOnApplyBody) => trustApi.shareOnApply(body), onSuccess: done });
}

/* ---------------- worker: checks and references ---------------- */

export function useMyVerification(enabled = true) {
  return useQuery({ queryKey: trustKeys.verification, queryFn: () => trustApi.verification(), enabled });
}

export function useSubmitId() {
  const done = useAfterPaperChange();
  return useMutation({ mutationFn: (body: SubmitIdBody) => trustApi.submitId(body), onSuccess: done });
}

export function useSubmitWorkReady() {
  const done = useAfterPaperChange();
  return useMutation({ mutationFn: () => trustApi.submitWorkReady(), onSuccess: done });
}

export function useMyReferences(enabled = true) {
  return useQuery({ queryKey: trustKeys.references, queryFn: () => trustApi.references(), enabled });
}

export function useAskReference() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateReferenceBody) => trustApi.askReference(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: trustKeys.references }),
  });
}

export function useRemoveReference() {
  const done = useAfterPaperChange();
  return useMutation({ mutationFn: (id: string) => trustApi.removeReference(id), onSuccess: done });
}

/* ---------------- jobs: what a job needs ---------------- */

export function useJobRequirements(jobId: string | undefined, enabled = true) {
  // Always asked again when a sheet opens: the person may just have added a paper or a language.
  return useQuery({ queryKey: trustKeys.jobRequirements(jobId ?? ''), queryFn: () => trustApi.jobRequirements(jobId ?? ''), enabled: enabled && !!jobId, staleTime: 0 });
}

export function useSetJobRequirements() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, body }: { jobId: string; body: JobRequirements }) => trustApi.setJobRequirements(jobId, body),
    onSuccess: (_data, { jobId }) => void qc.invalidateQueries({ queryKey: trustKeys.jobRequirements(jobId) }),
  });
}

/* ---------------- company ---------------- */

export function useCompanyChecks(enabled = true) {
  return useQuery({ queryKey: trustKeys.companyChecks, queryFn: () => companyTrustApi.checks(), enabled });
}

export function useSubmitCompanyCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SubmitCompanyCheckBody) => companyTrustApi.submitCheck(body),
    onSuccess: (data) => qc.setQueryData(trustKeys.companyChecks, data),
  });
}

export function useSetCompanyKind() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (kind: CompanyKind) => companyTrustApi.setKind(kind),
    onSuccess: (data) => {
      qc.setQueryData(trustKeys.companyChecks, data);
      void qc.invalidateQueries({ queryKey: ['company'] });
    },
  });
}

export function useSharedPapers(enabled = true) {
  return useQuery({ queryKey: trustKeys.companyShared, queryFn: () => companyTrustApi.shared(), enabled });
}

export function useAskedPapers(enabled = true) {
  return useQuery({ queryKey: trustKeys.companyAsked, queryFn: () => companyTrustApi.asked(), enabled });
}

export function useAskForPapers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDocumentRequestBody) => companyTrustApi.ask(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: trustKeys.companyAsked }),
  });
}

/**
 * One look at a marked copy: ask for a link, then for the picture. It is a button press (never an effect), so a look is
 * written to the worker's log exactly once. The caller turns the picture into an address and must give it back when done.
 */
export function useViewShared() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (shareId: string) => {
      const link = await companyTrustApi.viewLink(shareId);
      return companyTrustApi.privateView(link.token);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: trustKeys.companyShared }),
  });
}

export function useWithdrawAsk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => companyTrustApi.withdraw(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: trustKeys.companyAsked }),
  });
}

/** The dated checks on a company page. */
export function useCompanyTrust(companyId: string | undefined, enabled = true) {
  return useQuery({ queryKey: trustKeys.companyTrust(companyId ?? ''), queryFn: () => companyTrustApi.trustOf(companyId ?? ''), enabled: enabled && !!companyId });
}

/* ---------------- the page of a person who is asked for a reference (no login) ---------------- */

export function useReferenceInvite(token: string | undefined) {
  return useQuery({
    queryKey: trustKeys.reference(token ?? ''),
    queryFn: () => publicApi.reference(token ?? ''),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
    gcTime: 0, // nothing about the invitation is kept after the page is left
  });
}

export function useAnswerReference(token: string) {
  return useMutation({ mutationFn: (body: AnswerReferenceBody) => publicApi.answerReference(token, body) });
}
