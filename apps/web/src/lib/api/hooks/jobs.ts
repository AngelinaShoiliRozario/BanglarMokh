import type { Applicant, ApplicationStatus, CreateCompanyBody, CreateJobBody, Job, JobQuestion, PutCvBody, UpdateCompanyBody } from '@banglarmokh/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { companyApi, cvApi, jobsApi, type JobFilter, type Page } from '../endpoints';
import { useSession } from '@/lib/session';

/** Every key starts with "jobs", "company" or "cv", so one call can refresh a whole group. */
export const jobKeys = {
  list: (f: JobFilter) => ['jobs', 'list', f] as const,
  questions: (id: string) => ['jobs', 'questions', id] as const,
  company: ['company', 'mine'] as const,
  overview: ['company', 'overview'] as const,
  applicants: ['company', 'applicants'] as const,
  cv: ['cv'] as const,
};

type JobPages = InfiniteData<Page<Job>>;

/** Changes one job everywhere it is shown (the list and the employer panel) without asking the server again. */
export function patchJob(qc: QueryClient, id: string, fn: (j: Job) => Job): void {
  qc.setQueriesData<JobPages>({ queryKey: ['jobs', 'list'] }, (old) =>
    old ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map((j) => (j.id === id ? fn(j) : j)) })) } : old,
  );
}

/* ---------- worker side ---------- */

export function useJobs(filter: JobFilter) {
  return useInfiniteQuery({
    queryKey: jobKeys.list(filter),
    queryFn: ({ pageParam }) => jobsApi.list({ ...filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useApplyToJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => jobsApi.apply(id, note),
    onSuccess: (res, { id }) => patchJob(qc, id, (j) => ({ ...j, viewer: { ...j.viewer, applied: true, applicationStatus: res.status } })),
  });
}

export function useContactJob() {
  return useMutation({ mutationFn: (id: string) => jobsApi.contact(id) });
}

/** Questions are loaded only while the panel of that job is open. */
export function useJobQuestions(jobId: string, enabled: boolean) {
  return useQuery({ queryKey: jobKeys.questions(jobId), queryFn: () => jobsApi.questions(jobId), enabled });
}

function setQuestionCount(qc: QueryClient, jobId: string, delta: number): void {
  patchJob(qc, jobId, (j) => ({ ...j, questionCount: Math.max(0, j.questionCount + delta) }));
}

export function useAskQuestion(jobId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => jobsApi.ask(jobId, text),
    onSuccess: (q) => {
      qc.setQueryData<{ items: JobQuestion[] }>(jobKeys.questions(jobId), (old) => (old ? { items: [...old.items, q] } : { items: [q] }));
      setQuestionCount(qc, jobId, 1);
    },
  });
}

export function useAnswerQuestion(jobId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ questionId, text }: { questionId: string; text: string }) => jobsApi.answer(jobId, questionId, text),
    onSuccess: (q) => qc.setQueryData<{ items: JobQuestion[] }>(jobKeys.questions(jobId), (old) => old && { items: old.items.map((x) => (x.id === q.id ? q : x)) }),
  });
}

export function useRemoveQuestion(jobId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (questionId: string) => jobsApi.removeQuestion(jobId, questionId),
    onSuccess: (_r, questionId) => {
      qc.setQueryData<{ items: JobQuestion[] }>(jobKeys.questions(jobId), (old) => old && { items: old.items.filter((x) => x.id !== questionId) });
      setQuestionCount(qc, jobId, -1);
    },
  });
}

/* ---------- my CV ---------- */

export function useCv() {
  const status = useSession((s) => s.status);
  return useQuery({ queryKey: jobKeys.cv, queryFn: () => cvApi.get(), enabled: status === 'authenticated', staleTime: 60_000 });
}

export function usePutCv() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PutCvBody) => cvApi.put(body),
    onSuccess: (cv) => qc.setQueryData(jobKeys.cv, { cv }),
  });
}

/* ---------- employer side ---------- */

export function useMyCompany() {
  const status = useSession((s) => s.status);
  return useQuery({ queryKey: jobKeys.company, queryFn: () => companyApi.mine(), enabled: status === 'authenticated', staleTime: 60_000 });
}

export function useCreateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCompanyBody) => companyApi.create(body),
    onSuccess: (company) => {
      qc.setQueryData(jobKeys.company, { company });
      void qc.invalidateQueries({ queryKey: ['company'] });
    },
  });
}

export function useUpdateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateCompanyBody) => companyApi.update(body),
    onSuccess: (company) => {
      qc.setQueryData(jobKeys.company, { company });
      void qc.invalidateQueries({ queryKey: ['company', 'overview'] });
    },
  });
}

export function useCompanyOverview(enabled: boolean) {
  return useQuery({ queryKey: jobKeys.overview, queryFn: () => companyApi.overview(), enabled });
}

export function useCreateJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateJobBody) => jobsApi.create(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['company', 'overview'] });
      void qc.invalidateQueries({ queryKey: ['jobs', 'list'] });
    },
  });
}

export function useSetJobStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'closed' }) => jobsApi.setStatus(id, status),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['company', 'overview'] });
      void qc.invalidateQueries({ queryKey: ['jobs', 'list'] });
    },
  });
}

export function useDeleteJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => jobsApi.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['company'] });
      void qc.invalidateQueries({ queryKey: ['jobs', 'list'] });
    },
  });
}

type ApplicantPages = InfiniteData<Page<Applicant>>;

export function useApplicants(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: jobKeys.applicants,
    queryFn: ({ pageParam }) => companyApi.applicants(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** The new status shows at once; if the server refuses, the old one comes back. */
export function useSetApplicantStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ApplicationStatus }) => companyApi.setApplicantStatus(id, status),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: jobKeys.applicants });
      const before = qc.getQueryData<ApplicantPages>(jobKeys.applicants);
      qc.setQueryData<ApplicantPages>(jobKeys.applicants, (old) =>
        old && { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map((a) => (a.id === id ? { ...a, status } : a)) })) },
      );
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(jobKeys.applicants, ctx?.before),
  });
}

export function useContactApplicant() {
  return useMutation({ mutationFn: (id: string) => companyApi.contactApplicant(id) });
}
