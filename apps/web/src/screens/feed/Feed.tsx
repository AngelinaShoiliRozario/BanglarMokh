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

/**
 * The three quick buttons under "What's on your mind": three equal columns, each with the coloured icon on top and its label under it.
 * Stacked like this, a label has a whole column to itself, so on a 360 px phone it stays on one line, the three icons sit on one line
 * and the three labels start on one line. A longer label (Portuguese) wraps in the middle of its column, never off to the left.
 * No box of their own; they turn light grey when touched.
 */
const ACTION =
  'flex min-w-0 flex-col items-center gap-0.5 rounded-md px-1 py-1 text-center text-[13px] font-semibold leading-4 text-muted-2 transition-colors hover:bg-slate-100 active:bg-slate-200';

/** Home: stories, "write something", the safety notice, topic chips, and the feed with the groups and people strip inside it. */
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
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-4 [&>*]:flex-none">
        <h1 className="sr-only-label">{t('shell.nav.home')}</h1>
        <StoryRail />

        <section aria-label={t('feed.composerLabel')} className="bg-white pt-3">
          <div className="flex items-center gap-2 px-3 pb-3">
            <Link to={paths.myProfile} aria-label={t('post.openProfile', { name: me.name })} className="flex-none">
              <Avatar user={me} size={40} />
            </Link>
            <Link to={paths.newPost()} className="flex h-10 min-w-0 flex-1 items-center rounded-full bg-slate-100 px-3.5 text-[16px] text-muted-2 transition-colors hover:bg-slate-200">
              <span className="truncate">{t('post.create.placeholderPost', { name: firstName(me.name) })}</span>
            </Link>
          </div>
          <div className="mx-3 grid grid-cols-3 gap-1 border-t border-line-2 py-0.5">
            <Link to={paths.newPost()} className={ACTION}>
              <Fa name="image" strokeWidth={2.2} className="flex-none text-2xl text-ptGreen-600" />
              <span className="min-w-0 text-balance break-words">{t('feed.photoVideo')}</span>
            </Link>
            <Link to={paths.newPost({ kind: 'help', topic: 'papers' })} className={ACTION}>
              <Fa name="circle-question" strokeWidth={2.2} className="flex-none text-2xl text-tone-4-fg" />
              <span className="min-w-0 text-balance break-words">{t('feed.askHelp')}</span>
            </Link>
            <Link to={paths.newPost({ topic: 'housing' })} className={ACTION}>
              <Fa name="house" strokeWidth={2.2} className="flex-none text-2xl text-tone-0-fg" />
              <span className="min-w-0 text-balance break-words">{t('feed.roomShare')}</span>
            </Link>
          </div>
        </section>

        <aside aria-label={t('feed.notice.label')} className="flex gap-3 bg-white px-3 py-3">
          <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-tint text-ptGreen-600">
            <Fa name="shield-check" className="text-[22px]" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <p className="m-0 text-[15px] leading-5 text-ink">
              <strong className="font-semibold">{t('feed.notice.lead')}</strong> {t('feed.notice.body')}
            </p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink to={paths.jobs} variant="tint" size="fb">
                {t('feed.notice.openJobs')}
              </ButtonLink>
              <ButtonLink to={paths.services} variant="grey" size="fb">
                {t('feed.notice.openServices')}
              </ButtonLink>
            </div>
          </div>
        </aside>

        <FilterPills look="facebook" label={t('feed.chipsLabel')} options={chips} value={chip} onChange={setChip} className="bg-white px-3 py-2" />

        <div className="flex flex-col gap-2">
          {feed.isPending && (
            <>
              <Skeleton className="h-44 rounded-none bg-white" />
              <Skeleton className="h-56 rounded-none bg-white" />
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
              <Button variant="grey" size="fb" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
                {t('feed.showMore')}
              </Button>
            </div>
          )}
        </div>
      </main>
    </Screen>
  );
}
