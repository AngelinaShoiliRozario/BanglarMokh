import type { Group, Job, Service, UserBrief } from '@banglarmokh/contracts';
import { Briefcase } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar, MarkAvatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useSearchGroups, useSearchJobs, useSearchPeople, useSearchServices } from '@/lib/api/hooks/search';
import { cn } from '@/lib/cn';
import { cityLabel } from '@/lib/format';
import { groupMeta, groupName, groupTone } from '@/lib/groups';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { ApplySheet } from '@/screens/jobs/ApplySheet';
import { JobCard } from '@/screens/jobs/JobCard';
import { BookSheet } from '@/screens/services/BookSheet';
import { ServiceCard } from '@/screens/services/ServiceCard';
import { NO_FILTERS, activeFilters, shownCount, toJobFilters, toServiceFilters, type SearchFilters, type SearchTab } from './searchState';

/** What an empty tab says: "Nothing found for ...", or "... with these filters" when filters are on. */
function NothingFound({ q, tab, filters }: { q: string; tab: SearchTab; filters: SearchFilters }) {
  const { t } = useTranslation();
  const filtered = activeFilters(tab, filters).length > 0;
  return <EmptyState body={filtered ? t('search.empty.filtered') : t('search.empty.nothing', { q })} />;
}

/** The line above a list: "42 people". It is a polite live region, so a screen reader says the new number when the answer changes. */
export function CountLine({ children }: { children: string }) {
  return (
    <p role="status" aria-live="polite" className="m-0 px-4 pb-1 pt-3 text-[13px] font-bold text-muted">
      {children}
    </p>
  );
}

/* ---------- people and groups ---------- */

export function PersonRow({ user }: { user: UserBrief }) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  return (
    <Link to={paths.profile(user.id, meId)} className="flex min-h-[60px] items-center gap-3 rounded-2xl px-2 py-2 active:bg-page">
      <Avatar user={user} size={46} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold">{user.name}</span>
        {user.city && <span className="block truncate text-[13px] text-muted-2">{cityLabel(t, user.city)}</span>}
      </span>
    </Link>
  );
}

export function GroupRow({ group }: { group: Group }) {
  const { t } = useTranslation();
  return (
    <Link to={paths.group(group.id)} className="flex min-h-[60px] items-center gap-3 rounded-2xl px-2 py-2 active:bg-page">
      <MarkAvatar mark={group.mark} tone={groupTone(group)} size={46} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold text-ink">{groupName(t, group)}</span>
        <span className="truncate text-[13px] text-muted-2">{groupMeta(t, group)}</span>
      </span>
    </Link>
  );
}

export function PeopleResults({ q, filters }: { q: string; filters: SearchFilters }) {
  const { t } = useTranslation();
  const people = useSearchPeople(q, filters.city, true);
  if (people.isPending) return <Loading />;
  if (people.isError) return <ErrorState error={people.error} onRetry={() => void people.refetch()} />;
  const items = people.data.items;
  if (items.length === 0) return <NothingFound q={q} tab="people" filters={filters} />;
  return (
    <div className={cn('bg-white pb-6 transition-opacity', people.isPlaceholderData && 'opacity-60')}>
      <CountLine>{t('search.count.people', { count: people.data.total, shown: shownCount(people.data.total) })}</CountLine>
      <ul className="m-0 list-none px-2 p-0">
        {items.map((u) => (
          <li key={u.id}>
            <PersonRow user={u} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GroupResults({ q }: { q: string }) {
  const { t } = useTranslation();
  const groups = useSearchGroups(q, true);
  if (groups.isPending) return <Loading />;
  if (groups.isError) return <ErrorState error={groups.error} onRetry={() => void groups.refetch()} />;
  const items = groups.data.items;
  if (items.length === 0) return <NothingFound q={q} tab="groups" filters={NO_FILTERS} />;
  return (
    <div className={cn('bg-white pb-6 transition-opacity', groups.isPlaceholderData && 'opacity-60')}>
      <CountLine>{t('search.count.groups', { count: groups.data.total, shown: shownCount(groups.data.total) })}</CountLine>
      <ul className="m-0 list-none px-2 p-0">
        {items.map((g) => (
          <li key={g.id}>
            <GroupRow group={g} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- jobs and services (the same cards as the Jobs and Services tabs) ---------- */

/** Job cards with the Apply pop-up. */
export function JobList({ jobs }: { jobs: readonly Job[] }) {
  const [applying, setApplying] = useState<Job | null>(null);
  return (
    <>
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} onApply={setApplying} />
      ))}
      <ApplySheet job={applying} onClose={() => setApplying(null)} />
    </>
  );
}

/** Service cards with the Book pop-up. */
export function ServiceList({ services }: { services: readonly Service[] }) {
  const [booking, setBooking] = useState<Service | null>(null);
  return (
    <>
      {services.map((service) => (
        <ServiceCard key={service.id} service={service} onBook={setBooking} />
      ))}
      <BookSheet service={booking} onClose={() => setBooking(null)} />
    </>
  );
}

export function JobResults({ q, filters }: { q: string; filters: SearchFilters }) {
  const { t } = useTranslation();
  const jobs = useSearchJobs(q, toJobFilters(filters), true);
  if (jobs.isPending) return <Loading />;
  if (jobs.isError) return <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />;
  const items = jobs.data.pages.flatMap((p) => p.items);
  const total = jobs.data.pages[0]?.total ?? 0;
  if (items.length === 0) return <NothingFound q={q} tab="jobs" filters={filters} />;
  return (
    <div className={cn('flex flex-col gap-3 px-3 pb-6 transition-opacity', jobs.isPlaceholderData && 'opacity-60')}>
      <p role="status" aria-live="polite" className="m-0 flex items-center gap-1.5 px-1 pt-3 text-[13px] font-bold text-muted">
        <Briefcase size={14} aria-hidden="true" />
        {t('search.count.jobs', { count: total, shown: shownCount(total) })}
      </p>
      <JobList jobs={items} />
      {jobs.hasNextPage && (
        <Button variant="soft" size="lg" full loading={jobs.isFetchingNextPage} onClick={() => void jobs.fetchNextPage()}>
          {t('search.showMore')}
        </Button>
      )}
    </div>
  );
}

export function ServiceResults({ q, filters }: { q: string; filters: SearchFilters }) {
  const { t } = useTranslation();
  const services = useSearchServices(q, toServiceFilters(filters), true);
  if (services.isPending) return <Loading />;
  if (services.isError) return <ErrorState error={services.error} onRetry={() => void services.refetch()} />;
  const items = services.data.pages.flatMap((p) => p.items);
  const total = services.data.pages[0]?.total ?? 0;
  if (items.length === 0) return <NothingFound q={q} tab="services" filters={filters} />;
  return (
    <div className={cn('flex flex-col gap-3 px-3 pb-6 transition-opacity', services.isPlaceholderData && 'opacity-60')}>
      <CountLine>{t('search.count.services', { count: total, shown: shownCount(total) })}</CountLine>
      <ServiceList services={items} />
      {services.hasNextPage && (
        <Button variant="soft" size="lg" full loading={services.isFetchingNextPage} onClick={() => void services.fetchNextPage()}>
          {t('search.showMore')}
        </Button>
      )}
    </div>
  );
}
