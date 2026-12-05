import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { PostCard } from '@/components/post/PostCard';
import { StoryRail } from '@/components/story/StoryRail';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { flatPosts, useFeed, type FeedKey } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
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

/** Home: stories, "write something", groups and people, topic chips and the feed. */
export function Feed() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const [chip, setChip] = useState<Chip>('all');
  const feed = useFeed(CHIP_FILTER[chip]);
  if (!me) return null;

  const posts = flatPosts(feed.data);
  const chips: ReadonlyArray<{ id: Chip; label: string }> = [
    { id: 'all', label: t('feed.chips.all') },
    { id: 'help', label: t('feed.chips.help') },
    { id: 'housing', label: t('feed.chips.housing') },
    { id: 'video', label: `🎬 ${t('feed.chips.video')}` },
  ];

  return (
    <Screen className="bg-slate-100">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto pb-6 [&>*]:flex-none">
        <h1 className="sr-only-label">{t('shell.nav.home')}</h1>
        <StoryRail />

        <section aria-label={t('feed.composerLabel')} className="border-y border-slate-200 bg-white p-3.5">
          <div className="flex items-center gap-2.5">
            <Avatar user={me} size={40} className="rounded-full border border-slate-200" />
            <Link to={paths.newPost({ kind: 'help' })} className="flex-1 rounded-full bg-slate-100 px-4 py-2.5 text-left text-xs font-medium text-slate-500 transition hover:bg-slate-200/70">
              {t('feed.composerHint')}
            </Link>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1 border-t border-slate-100 pt-2.5 text-[11px] font-semibold text-slate-600">
            <Link to={paths.newPost()} className="flex items-center justify-center gap-1.5 rounded-lg py-1.5 hover:bg-slate-50">
              <Fa name="video" className="text-ptRed-500" />
              <span>{t('feed.photoVideo')}</span>
            </Link>
            <Link to={paths.newPost({ kind: 'help', topic: 'papers' })} className="flex items-center justify-center gap-1.5 rounded-lg py-1.5 hover:bg-slate-50">
              <Fa name="circle-question" className="text-ptGreen-600" />
              <span>{t('feed.askHelp')}</span>
            </Link>
            <Link to={paths.newPost({ topic: 'housing' })} className="flex items-center justify-center gap-1.5 rounded-lg py-1.5 hover:bg-slate-50">
              <Fa name="house-user" className="text-amber-500" />
              <span>{t('feed.roomShare')}</span>
            </Link>
          </div>
        </section>

        <GroupsStrip />

        <div role="group" aria-label={t('feed.chipsLabel')} className="no-scrollbar flex gap-2 overflow-x-auto px-3">
          {chips.map((c) => {
            const on = c.id === chip;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => setChip(c.id)}
                className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold', on ? 'bg-ptGreen-600 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600')}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {feed.isPending && (
            <>
              <Skeleton className="h-44 rounded-none" />
              <Skeleton className="h-56 rounded-none" />
            </>
          )}
          {feed.isError && <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />}
          {feed.isSuccess && posts.length === 0 && <EmptyState body={chip === 'all' ? t('feed.empty') : t('feed.emptyFilter')} />}
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
          {feed.hasNextPage && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={feed.isFetchingNextPage}
                onClick={() => void feed.fetchNextPage()}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-ptGreen-700 shadow-sm disabled:opacity-60"
              >
                {t('feed.showMore')}
              </button>
            </div>
          )}
        </div>
      </main>
    </Screen>
  );
}
