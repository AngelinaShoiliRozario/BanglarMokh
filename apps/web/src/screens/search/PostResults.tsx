import type { TagPage } from '@banglarmokh/contracts';
import { Flag, Hash } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PostCard } from '@/components/post/PostCard';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useSearchPosts } from '@/lib/api/hooks/search';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { activeFilters, shownCount, toPostFilters, type SearchFilters } from './searchState';

interface PostResultsProps {
  q: string;
  filters: SearchFilters;
  /** The text is "#room": show the page of that tag (its name, how many posts, Report, and "hidden") above the posts. */
  tagMode: boolean;
  /** The tag word as it was typed, for the "nobody used it yet" page. */
  tagLabel?: string;
}

/** The Posts tab, and the page of a tag. Every post in the answer is one the person is allowed to see (the server decides, not this screen). */
export function PostResults({ q, filters, tagMode, tagLabel = '' }: PostResultsProps) {
  const { t } = useTranslation();
  const posts = useSearchPosts(q, toPostFilters(filters), true);
  const pages = posts.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const total = pages[0]?.total ?? 0;
  const tag = pages[0]?.tag ?? null;
  const filtered = activeFilters('posts', filters).length > 0;

  if (posts.isPending) return <Loading />;
  if (posts.isError) return <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />;

  if (tagMode && tag === null) {
    return (
      <EmptyState
        icon={<Hash size={30} aria-hidden="true" />}
        title={t('search.tag.emptyTitle', { label: tagLabel })}
        body={t('search.tag.emptyBody')}
        action={
          <ButtonLink to={paths.newPost({ tag: tagLabel })} size="md">
            {t('search.tag.write', { label: tagLabel })}
          </ButtonLink>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-2 pb-6">
      {tagMode && tag && <TagHeader tag={tag} />}
      {tag?.hidden ? null : items.length === 0 ? (
        <EmptyState
          body={filtered ? t('search.empty.filtered') : t('search.empty.nothing', { q })}
          action={
            filtered || tagMode ? undefined : (
              <ButtonLink to={paths.newPost({ kind: 'help' })} variant="tint" size="md">
                {t('search.empty.ask')}
              </ButtonLink>
            )
          }
        />
      ) : (
        <>
          {(!tagMode || filtered) && (
            <p role="status" aria-live="polite" className="m-0 px-4 pt-3 text-[13px] font-bold text-muted">
              {t('search.count.posts', { count: total, shown: shownCount(total) })}
            </p>
          )}
          <div className={cn('flex flex-col gap-2 transition-opacity', posts.isPlaceholderData && 'opacity-60')}>
            {items.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
          {posts.hasNextPage && (
            <div className="flex justify-center pt-1">
              <Button variant="grey" size="fb" loading={posts.isFetchingNextPage} onClick={() => void posts.fetchNextPage()}>
                {t('search.showMore')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The top of a tag page: "#room", how many posts, a Report button, and a way to write a post with the tag. A hidden tag says so and shows no posts. */
function TagHeader({ tag }: { tag: NonNullable<TagPage['tag']> }) {
  const { t } = useTranslation();
  return (
    <section aria-label={`#${tag.label}`} className="flex flex-col gap-3 bg-white px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 break-words text-[22px] font-extrabold leading-7 text-ink">#{tag.label}</h2>
          {!tag.hidden && <p className="m-0 text-[14px] text-muted">{t('search.tag.posts', { count: tag.posts })}</p>}
        </div>
        <Link
          to={paths.report('tag', tag.id)}
          className="inline-flex h-11 flex-none items-center gap-1.5 rounded-full bg-slate-100 px-3.5 text-[13px] font-bold text-ink hover:bg-slate-200"
        >
          <Flag size={16} strokeWidth={2.2} aria-hidden="true" />
          {t('search.tag.report')}
        </Link>
      </div>
      {tag.hidden ? (
        <div role="note" className="rounded-[14px] bg-[#fbf1e1] px-3.5 py-3 text-[13px] leading-[19px] text-[#5c3d00]">
          <p className="m-0 font-extrabold">{t('search.tag.hiddenTitle')}</p>
          <p className="m-0">{t('search.tag.hiddenBody')}</p>
        </div>
      ) : (
        <ButtonLink to={paths.newPost({ tag: tag.label })} variant="tint" size="md" full>
          {t('search.tag.write', { label: tag.label })}
        </ButtonLink>
      )}
    </section>
  );
}
