import { Bell, CircleHelp, Image as ImageIcon, Search, ShieldCheck, Video } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { PostCard } from '@/components/post/PostCard';
import { StoryRail } from '@/components/story/StoryRail';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Chip';
import { IconLink } from '@/components/ui/IconButton';
import { Logo } from '@/components/ui/Logo';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useCounters } from '@/lib/api/hooks/counters';
import { flatPosts, useFeed } from '@/lib/api/hooks/posts';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';

type Tab = 'community' | 'jobs' | 'services';

/** Screen 5: the home feed. */
export function Feed() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const counters = useCounters();
  const [portal, setPortal] = useState<Exclude<Tab, 'community'> | null>(null);
  const feed = useFeed();
  if (!me) return null;

  const posts = flatPosts(feed.data);
  const unread = counters.data?.notifications ?? 0;
  const tabs = [
    { id: 'community', label: t('feed.tabs.community') },
    { id: 'jobs', label: t('feed.tabs.jobs') },
    { id: 'services', label: t('feed.tabs.services') },
  ] as const;

  return (
    <Screen className="bg-page">
      <header className="flex flex-none flex-col gap-2.5 border-b border-line bg-white px-4 pb-3 pt-2.5">
        <div className="flex h-11 items-center gap-2">
          <Logo height={30} />
          <h1 className="m-0 min-w-0 flex-1 truncate text-[23px] font-extrabold tracking-[-0.7px]">
            <span className="text-logo-green">{brand.wordmark[0]}</span>
            <span className="text-logo-red">{brand.wordmark[1]}</span>
          </h1>
          <IconLink to="/search" label={t('feed.search')} tone="tile">
            <Search size={20} strokeWidth={2.2} aria-hidden="true" />
          </IconLink>
          <IconLink to="/notifications" label={unread > 0 ? t('feed.notificationsNew', { count: unread }) : t('feed.notifications')} tone="tile">
            <Bell size={20} strokeWidth={2.2} aria-hidden="true" />
            {unread > 0 && (
              <span aria-hidden="true" className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-[9px] border-2 border-white bg-danger px-1 text-[11px] font-extrabold text-white">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </IconLink>
          <Link to={paths.profile(me.id, me.id)} aria-label={t('feed.yourProfile')} className="block h-11 w-11 flex-none overflow-hidden rounded-full">
            <Avatar user={me} size={44} />
          </Link>
        </div>
        <Segmented label={t('feed.tabsLabel')} options={tabs} value={portal ?? 'community'} onChange={(id) => setPortal(id === 'community' ? null : id)} />
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-4 [&>*]:flex-none">
        {portal && (
          <div role="status" className="mx-3 mt-2.5 flex items-center gap-2.5 rounded-[14px] bg-ink px-3.5 py-3 text-[13px] leading-[19px] text-white">
            <span className="min-w-0 flex-1">{t('feed.portal', { name: t(`feed.tabs.${portal}`) })}</span>
            <button type="button" onClick={() => setPortal(null)} className="h-9 flex-none rounded-[10px] bg-[#2c3a33] px-3 text-[13px] font-bold text-white">
              {t('common.ok')}
            </button>
          </div>
        )}

        <StoryRail />

        <section className="flex flex-col gap-3 bg-white px-4 py-3.5" aria-label={t('feed.composerLabel')}>
          <div className="flex items-center gap-3">
            <Avatar user={me} size={42} />
            <Link to={paths.newPost()} className="flex h-11 min-w-0 flex-1 items-center truncate rounded-full bg-page px-4 text-[15px] text-muted">
              {t('feed.composer', { name: firstName(me.name) })}
            </Link>
          </div>
          <div className="flex gap-2">
            <Link to={paths.newPost()} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-field text-[13px] font-bold">
              <ImageIcon size={18} strokeWidth={2.2} className="text-brand" aria-hidden="true" />
              {t('feed.photo')}
            </Link>
            <Link to={paths.newPost()} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-field text-[13px] font-bold">
              <Video size={18} strokeWidth={2.2} className="text-danger" aria-hidden="true" />
              {t('feed.video')}
            </Link>
            <Link to={paths.newPost({ kind: 'help' })} className="flex h-11 flex-[1.3] items-center justify-center gap-1.5 rounded-xl bg-field text-[13px] font-bold">
              <CircleHelp size={18} strokeWidth={2.2} className="text-tone-4-fg" aria-hidden="true" />
              {t('feed.askHelp')}
            </Link>
          </div>
        </section>

        <aside className="mx-3 flex gap-3 rounded-2xl bg-brand-tint p-3.5">
          <ShieldCheck size={22} className="mt-px flex-none text-brand" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <p className="m-0 text-[14px] leading-5 text-ink-2">
              <Trans i18nKey="feed.notice" components={{ b: <strong /> }} />
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setPortal('jobs')}>
                {t('feed.openJobs')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPortal('services')}>
                {t('feed.openServices')}
              </Button>
            </div>
          </div>
        </aside>

        {feed.isPending && (
          <>
            <Skeleton className="mx-3 h-44 rounded-card" />
            <Skeleton className="mx-3 h-56 rounded-card" />
          </>
        )}
        {feed.isError && <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />}
        {feed.isSuccess && posts.length === 0 && <EmptyState body={t('feed.empty')} />}
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
        {feed.hasNextPage && (
          <div className="flex justify-center">
            <Button variant="outline" loading={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
              {t('feed.showMore')}
            </Button>
          </div>
        )}
      </main>
    </Screen>
  );
}
