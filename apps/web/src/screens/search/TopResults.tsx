import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PostCard } from '@/components/post/PostCard';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useSearchTop } from '@/lib/api/hooks/search';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { GroupRow, JobList, PersonRow, ServiceList } from './ListResults';
import type { SearchTab } from './searchState';

interface TopResultsProps {
  q: string;
  /** "See all" under one kind of result: open that tab. */
  onSeeAll: (tab: SearchTab) => void;
}

/** The Top tab: a few of each kind, so one search shows the best of everything. */
export function TopResults({ q, onSeeAll }: TopResultsProps) {
  const { t } = useTranslation();
  const top = useSearchTop(q, true);
  if (top.isPending) return <Loading />;
  if (top.isError) return <ErrorState error={top.error} onRetry={() => void top.refetch()} />;

  const d = top.data;
  const nothing = d.posts.length + d.people.length + d.groups.length + d.jobs.length + d.services.length === 0;
  if (nothing) {
    return (
      <EmptyState
        body={`${t('search.empty.nothing', { q })} ${t('search.empty.hint')}`}
        action={
          <div className="flex flex-col items-center gap-2">
            <p className="m-0 max-w-[280px] text-[13px] leading-[19px] text-muted">{t('search.empty.askBody')}</p>
            <ButtonLink to={paths.newPost({ kind: 'help' })} variant="tint" size="md">
              {t('search.empty.ask')}
            </ButtonLink>
          </div>
        }
      />
    );
  }

  return (
    <div className={cn('flex flex-col gap-2 pb-8 transition-opacity', top.isPlaceholderData && 'opacity-60')}>
      {d.people.length > 0 && (
        <Section title={t('search.tabs.people')} onSeeAll={() => onSeeAll('people')} padded>
          <ul className="m-0 list-none p-0">
            {d.people.map((u) => (
              <li key={u.id}>
                <PersonRow user={u} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {d.groups.length > 0 && (
        <Section title={t('search.tabs.groups')} onSeeAll={() => onSeeAll('groups')} padded>
          <ul className="m-0 list-none p-0">
            {d.groups.map((g) => (
              <li key={g.id}>
                <GroupRow group={g} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {d.posts.length > 0 && (
        <Section title={t('search.tabs.posts')} onSeeAll={() => onSeeAll('posts')}>
          <div className="flex flex-col gap-2">
            {d.posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        </Section>
      )}
      {d.jobs.length > 0 && (
        <Section title={t('search.tabs.jobs')} onSeeAll={() => onSeeAll('jobs')}>
          <div className="flex flex-col gap-3 px-3">
            <JobList jobs={d.jobs} />
          </div>
        </Section>
      )}
      {d.services.length > 0 && (
        <Section title={t('search.tabs.services')} onSeeAll={() => onSeeAll('services')}>
          <div className="flex flex-col gap-3 px-3">
            <ServiceList services={d.services} />
          </div>
        </Section>
      )}
    </div>
  );
}

/** One kind of result with its heading and a "See all" button. */
function Section({ title, onSeeAll, padded = false, children }: { title: string; onSeeAll: () => void; padded?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-1', padded && 'bg-white pb-2')}>
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <h2 id={id} className="m-0 text-[17px] font-extrabold text-ink">
          {title}
        </h2>
        <button
          type="button"
          aria-label={t('search.top.seeAllLabel', { what: title })}
          onClick={onSeeAll}
          className="inline-flex h-11 items-center rounded-full px-3 text-[14px] font-bold text-ptGreen-700 hover:bg-ptGreen-50"
        >
          {t('search.top.seeAll')}
        </button>
      </div>
      <div className={cn(padded && 'px-2')}>{children}</div>
    </section>
  );
}
