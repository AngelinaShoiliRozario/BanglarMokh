import {
  cities,
  jobCategories,
  postSearchSorts,
  postSearchTypes,
  postSearchWhens,
  searchTabs,
  searchTotalCap,
  serviceCategories,
} from '@banglarmokh/contracts/constants';
import type { JobSearchFilters, PostFilters, ServiceSearchFilters } from '@/lib/api/endpoints';

/**
 * Everything the search page remembers lives in the ADDRESS (/search?q=room&tab=posts&city=Lisbon), so Back, a reload and a shared link all
 * show the same result. Nothing from the address is trusted: every value is checked against a fixed list here, and the server checks again.
 */

export type SearchTab = (typeof searchTabs)[number];
export type PostType = (typeof postSearchTypes)[number];
export type PostWhen = (typeof postSearchWhens)[number];
export type PostSort = (typeof postSearchSorts)[number];

/** Tabs that have a Filters sheet. "Top" and "Groups" have none. */
export type FilterTab = 'posts' | 'people' | 'jobs' | 'services';

/** The filters of all tabs together. Every one starts "off" (see NO_FILTERS). */
export interface SearchFilters {
  city: string | undefined;
  type: PostType;
  when: PostWhen;
  sort: PostSort;
  /** A job type on the Jobs tab, a service type on the Services tab. */
  category: string | undefined;
  housing: boolean;
  /** At least this many euros a month (jobs). */
  payMin: number | undefined;
}

export const NO_FILTERS: SearchFilters = { city: undefined, type: 'all', when: 'any', sort: 'newest', category: undefined, housing: false, payMin: undefined };

/** The pay steps of the Jobs filter, in euros a month. */
export const PAY_STEPS = [800, 1000, 1200, 1500] as const;

/** The server takes up to 60 characters. */
export const MAX_QUERY = 60;

export interface SearchState {
  q: string;
  tab: SearchTab;
  filters: SearchFilters;
}

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined => list.find((item) => item === value);

/** One line, no control characters, no double spaces, at most 60 letters. */
export function cleanQuery(raw: string): string {
  return [...raw.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_QUERY).join('').trim();
}

export function readSearch(params: URLSearchParams): SearchState {
  const pay = params.get('pay');
  return {
    q: cleanQuery(params.get('q') ?? ''),
    tab: pick(searchTabs, params.get('tab')) ?? 'top',
    filters: {
      city: pick(cities, params.get('city')),
      type: pick(postSearchTypes, params.get('type')) ?? 'all',
      when: pick(postSearchWhens, params.get('when')) ?? 'any',
      sort: pick(postSearchSorts, params.get('sort')) ?? 'newest',
      category: pick([...jobCategories, ...serviceCategories], params.get('category')),
      housing: params.get('housing') === '1',
      payMin: PAY_STEPS.find((step) => String(step) === pay),
    },
  };
}

/** A tag search starts with "#". It always shows posts. */
export const isTagQuery = (q: string): boolean => q.startsWith('#');

/** At least 2 letters (not counting "#"), so nobody can list everything with one letter. */
export const isSearchable = (q: string): boolean => [...q.replace(/^#/, '').trim()].length >= 2;

/** "42", or "1000+" when the server stopped counting. */
export const shownCount = (total: number): string => (total >= searchTotalCap ? `${searchTotalCap}+` : String(total));

/** A copy of the address with some values set, and the ones given as undefined removed. */
export function patchParams(current: URLSearchParams, patch: Readonly<Record<string, string | undefined>>): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === '') next.delete(key);
    else next.set(key, value);
  }
  return next;
}

/* ---------- the filters of one tab ---------- */

export type FilterKey = 'city' | 'type' | 'when' | 'sort' | 'category' | 'housing' | 'pay';

/** Which filters each tab has. */
const KEYS: Record<SearchTab, readonly FilterKey[]> = {
  top: [],
  groups: [],
  posts: ['city', 'type', 'when', 'sort'],
  people: ['city'],
  jobs: ['city', 'category', 'housing', 'pay'],
  services: ['city', 'category'],
};

export const filterKeysOf = (tab: SearchTab): readonly FilterKey[] => KEYS[tab];

const inList = <T extends string>(list: readonly T[], value: string | undefined): T | undefined => list.find((item) => item === value);

/** Only the filters that belong to this tab (a job type means nothing on the Posts tab). The others are "off". */
export function relevantFilters(tab: SearchTab, f: SearchFilters): SearchFilters {
  const keys = KEYS[tab];
  return {
    city: keys.includes('city') ? f.city : undefined,
    type: keys.includes('type') ? f.type : 'all',
    when: keys.includes('when') ? f.when : 'any',
    sort: keys.includes('sort') ? f.sort : 'newest',
    category: keys.includes('category') ? (tab === 'jobs' ? inList(jobCategories, f.category) : inList(serviceCategories, f.category)) : undefined,
    housing: keys.includes('housing') ? f.housing : false,
    payMin: keys.includes('pay') ? f.payMin : undefined,
  };
}

/** One filter that is switched on, for the chips under the tabs. `value` is the code ("Lisbon", "photos", 1000). */
export interface ActiveFilter {
  key: FilterKey;
  value: string;
}

export function activeFilters(tab: SearchTab, f: SearchFilters): ActiveFilter[] {
  const r = relevantFilters(tab, f);
  const out: ActiveFilter[] = [];
  if (r.city) out.push({ key: 'city', value: r.city });
  if (r.type !== 'all') out.push({ key: 'type', value: r.type });
  if (r.when !== 'any') out.push({ key: 'when', value: r.when });
  if (r.sort !== 'newest') out.push({ key: 'sort', value: r.sort });
  if (r.category) out.push({ key: 'category', value: r.category });
  if (r.housing) out.push({ key: 'housing', value: 'yes' });
  if (r.payMin !== undefined) out.push({ key: 'pay', value: String(r.payMin) });
  return out;
}

/** The address values for the filters of one tab. A filter that is "off" is removed from the address. */
export function filterPatch(tab: SearchTab, f: SearchFilters): Record<string, string | undefined> {
  const r = relevantFilters(tab, f);
  const patch: Record<string, string | undefined> = {};
  for (const key of KEYS[tab]) {
    switch (key) {
      case 'city':
        patch['city'] = r.city;
        break;
      case 'type':
        patch['type'] = r.type === 'all' ? undefined : r.type;
        break;
      case 'when':
        patch['when'] = r.when === 'any' ? undefined : r.when;
        break;
      case 'sort':
        patch['sort'] = r.sort === 'newest' ? undefined : r.sort;
        break;
      case 'category':
        patch['category'] = r.category;
        break;
      case 'housing':
        patch['housing'] = r.housing ? '1' : undefined;
        break;
      case 'pay':
        patch['pay'] = r.payMin === undefined ? undefined : String(r.payMin);
        break;
    }
  }
  return patch;
}

/** Switching one filter off (the little x on its chip). */
export const clearOne = (key: FilterKey): Record<string, string | undefined> => (key === 'pay' ? { pay: undefined } : { [key]: undefined });

/* ---------- what the server is asked ---------- */

export const toPostFilters = (f: SearchFilters): PostFilters => ({
  ...(f.city ? { city: f.city } : {}),
  ...(f.type !== 'all' ? { type: f.type } : {}),
  ...(f.when !== 'any' ? { when: f.when } : {}),
  ...(f.sort !== 'newest' ? { sort: f.sort } : {}),
});

export const toJobFilters = (f: SearchFilters): JobSearchFilters => ({
  ...(f.city ? { city: f.city } : {}),
  ...(inList(jobCategories, f.category) ? { category: f.category } : {}),
  ...(f.housing ? { housing: true } : {}),
  ...(f.payMin !== undefined ? { payMin: f.payMin } : {}),
});

export const toServiceFilters = (f: SearchFilters): ServiceSearchFilters => ({
  ...(f.city ? { city: f.city } : {}),
  ...(inList(serviceCategories, f.category) ? { category: f.category } : {}),
});
