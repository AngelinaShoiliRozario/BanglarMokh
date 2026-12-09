import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { searchApi, tagsApi, type JobSearchFilters, type PostFilters, type ServiceSearchFilters } from '../endpoints';

/**
 * Tags and the search page. Every call waits for a text (`enabled`), keeps the last answer on screen while the next one loads,
 * and keeps an answer for a short time, so going back and forth over the same words does not ask the server again.
 * The server limits search to 60 calls a minute per person; the screen also waits 300 ms after the last key.
 */
const STALE = 30_000;

export const searchKeys = {
  top: (q: string) => ['search-top', q] as const,
  posts: (q: string, f: PostFilters) => ['search-posts', q, f] as const,
  people: (q: string, city: string | undefined) => ['search-people', q, city ?? ''] as const,
  groups: (q: string) => ['search-groups', q] as const,
  jobs: (q: string, f: JobSearchFilters) => ['search-jobs', q, f] as const,
  services: (q: string, f: ServiceSearchFilters) => ['search-services', q, f] as const,
};

/** Tags to offer while someone types ("ro" offers #room). An empty text gives the most used tags and the starter tags. */
export function useTagSuggestions(q: string, enabled = true) {
  return useQuery({
    queryKey: ['tag-suggest', q.toLowerCase()],
    queryFn: ({ signal }) => tagsApi.suggest(q, signal),
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** Tags that several different people used in the last 30 days. */
export function useTrendingTags() {
  return useQuery({ queryKey: ['tag-trending'], queryFn: () => tagsApi.trending(), staleTime: 60_000, retry: false });
}

export function useSearchTop(q: string, enabled: boolean) {
  return useQuery({ queryKey: searchKeys.top(q), queryFn: ({ signal }) => searchApi.top(q, signal), enabled, staleTime: STALE, placeholderData: keepPreviousData });
}

export function useSearchPosts(q: string, filters: PostFilters, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: searchKeys.posts(q, filters),
    queryFn: ({ pageParam, signal }) => searchApi.posts(q, { ...filters, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });
}

export function useSearchPeople(q: string, city: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: searchKeys.people(q, city), queryFn: ({ signal }) => searchApi.people(q, { city }, signal), enabled, staleTime: STALE, placeholderData: keepPreviousData });
}

export function useSearchGroups(q: string, enabled: boolean) {
  return useQuery({ queryKey: searchKeys.groups(q), queryFn: ({ signal }) => searchApi.groups(q, signal), enabled, staleTime: STALE, placeholderData: keepPreviousData });
}

export function useSearchJobs(q: string, filters: JobSearchFilters, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: searchKeys.jobs(q, filters),
    queryFn: ({ pageParam, signal }) => searchApi.jobs(q, { ...filters, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });
}

export function useSearchServices(q: string, filters: ServiceSearchFilters, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: searchKeys.services(q, filters),
    queryFn: ({ pageParam, signal }) => searchApi.services(q, { ...filters, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });
}

/** What the "Show 42 posts" button of a Filters sheet counts: the same search as the list, asking for one result, so only the total matters. */
export type CountRequest =
  | { tab: 'posts'; q: string; filters: PostFilters }
  | { tab: 'people'; q: string; filters: { city?: string } }
  | { tab: 'jobs'; q: string; filters: JobSearchFilters }
  | { tab: 'services'; q: string; filters: ServiceSearchFilters };

export function useResultCount(request: CountRequest, enabled: boolean) {
  return useQuery({
    queryKey: ['search-count', request.tab, request.q, request.filters] as const,
    queryFn: async ({ signal }): Promise<number> => {
      switch (request.tab) {
        case 'posts':
          return (await searchApi.posts(request.q, { ...request.filters, limit: 1 }, signal)).total;
        case 'people':
          return (await searchApi.people(request.q, request.filters, signal)).total;
        case 'jobs':
          return (await searchApi.jobs(request.q, { ...request.filters, limit: 1 }, signal)).total;
        case 'services':
          return (await searchApi.services(request.q, { ...request.filters, limit: 1 }, signal)).total;
      }
    },
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });
}
