import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { PostCard } from '@/components/post/PostCard';
import { StoryRail } from '@/components/story/StoryRail';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/Chip';
import { Fa } from '@/components/ui/Fa';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { flatPosts, useFeed, type FeedKey } from '@/lib/api/hooks/posts';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';
import { GroupsStrip } from './GroupsStrip';

type Chip = 'all' | 'help' | 'housing' | 'video';

/** What each chip asks the server for. "NIF & AIMA Help" is the Papers topic, "Room / Seat" is the Housing topic. */
const CHIP_FILTER: Record<Chip, FeedKey> = {
  all: {},
  help: { topic: 'papers' },
  housing: { topic: 'housing' },
  video: { media: 'video' },
};

/** The three quick buttons under "What's on your mind": 44px high, light grey, a coloured icon (design). */
const TILE = 'flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-50 px-2 text-center text-[13px] font-bold leading-4 text-ink transition hover:bg-slate-100';

/** Home: stories, "write something", the safety notice, groups and people, topic chips and the feed. */
export function Feed() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const [chip, setChip] = useState<Chip>('all');
  const feed = useFeed(CHIP_FILTER[chip]);
  if (!me) return null;

  const posts = flatPosts(feed.data);
  const [first, ...rest] = posts;
  const chips: ReadonlyArray<{ id: Chip; label: string }> = [
    { id: 'all', label: t('feed.chips.all') },
    { id: 'help', label: t('feed.chips.help') },
    { id: 'housing', label: t('feed.chips.housing') },
    { id: 'video', label: t('feed.chips.video') },
  ];

  return (
    <Screen className="bg-page">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-4 [&>*]:flex-none">
        <h1 className="sr-only-label">{t('shell.nav.home')}</h1>
        <StoryRail />

        <section aria-label={t('feed.composerLabel')} className="flex flex-col gap-3 bg-white px-4 py-3.5">
          <div className="flex items-center gap-3">
            <Avatar user={me} size={42} />
            <Link to={paths.newPost()} className="flex h-11 min-w-0 flex-1 items-center rounded-full bg-page px-4 text-[15px] text-muted transition hover:bg-slate-200/70">
              <span className="truncate">{t('post.create.placeholderPost', { name: firstName(me.name) })}</span>
            </Link>
          </div>
          <div className="flex gap-2">
            <Link to={paths.newPost()} className={TILE}>
              <Fa name="image" strokeWidth={2.2} className="flex-none text-lg text-ptGreen-600" />
              <span>{t('feed.photoVideo')}</span>
            </Link>
            <Link to={paths.newPost({ kind: 'help', topic: 'papers' })} className={TILE}>
              <Fa name="circle-question" strokeWidth={2.2} className="flex-none text-lg text-tone-4-fg" />
              <span>{t('feed.askHelp')}</span>
            </Link>
            <Link to={paths.newPost({ topic: 'housing' })} className={TILE}>
              <Fa name="house" strokeWidth={2.2} className="flex-none text-lg text-tone-0-fg" />
              <span>{t('feed.roomShare')}</span>
            </Link>
          </div>
        </section>

        <aside aria-label={t('feed.notice.label')} className="mx-3 flex gap-3 rounded-2xl bg-brand-tint p-3.5">
          <Fa name="shield-check" className="mt-px flex-none text-[22px] text-ptGreen-600" />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <p className="m-0 text-sm leading-5 text-ink-green">
              <strong>{t('feed.notice.lead')}</strong> {t('feed.notice.body')}
            </p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink to={paths.jobs} size="sm">
                {t('feed.notice.openJobs')}
              </ButtonLink>
              <ButtonLink to={paths.services} variant="outline" size="sm">
                {t('feed.notice.openServices')}
              </ButtonLink>
            </div>
          </div>
        </aside>

        <FilterPills label={t('feed.chipsLabel')} options={chips} value={chip} onChange={setChip} className="px-3" idleClassName="bg-white text-ink hover:bg-slate-50" />

        <div className="flex flex-col gap-2.5">
          {feed.isPending && (
            <>
              <Skeleton className="mx-3 h-44 rounded-[20px]" />
              <Skeleton className="mx-3 h-56 rounded-[20px]" />
            </>
          )}
          {feed.isError && <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />}
          {feed.isSuccess && posts.length === 0 && <EmptyState body={chip === 'all' ? t('feed.empty') : t('feed.emptyFilter')} />}
          {first && <PostCard post={first} />}
          <GroupsStrip />
          {rest.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
          {feed.hasNextPage && (
            <div className="flex justify-center pt-1">
              <Button variant="outline" size="pill" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
                {t('feed.showMore')}
              </Button>
            </div>
          )}
        </div>
      </main>
    </Screen>
  );
}
