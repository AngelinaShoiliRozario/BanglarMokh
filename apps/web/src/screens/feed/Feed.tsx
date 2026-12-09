import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { PostCard } from '@/components/post/PostCard';
import { StoryRail } from '@/components/story/StoryRail';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { flatPosts, useFeed, type FeedKey } from '@/lib/api/hooks/posts';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';
import { GroupsStrip } from './GroupsStrip';

/**
 * The Home feed is one plain list, with no filter. Looking for one topic (papers, a room, videos) is what Search is for.
 * The server still understands the `topic` and `media` options, so Search can use them later.
 */
const EVERYTHING: FeedKey = {};

/**
 * The three quick buttons under "What's on your mind": three equal columns, each with the coloured icon on top and its label under it.
 * Stacked like this, a label has a whole column to itself, so on a 360 px phone it stays on one line, the three icons sit on one line
 * and the three labels start on one line. A longer label (Portuguese) wraps in the middle of its column, never off to the left.
 * No box of their own; they turn light grey when touched.
 */
const ACTION =
  'flex min-w-0 flex-col items-center gap-0.5 rounded-md px-1 py-1 text-center text-[13px] font-semibold leading-4 text-muted-2 transition-colors hover:bg-slate-100 active:bg-slate-200';

/**
 * Home, in this order: "What's on your mind?" with its three quick buttons, the story cards, one short safety line,
 * and then the feed with the groups and people strip inside it.
 */
export function Feed() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const feed = useFeed(EVERYTHING);
  if (!me) return null;

  const posts = flatPosts(feed.data);
  const [first, ...rest] = posts;

  return (
    <Screen className="bg-page">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-4 [&>*]:flex-none">
        <h1 className="sr-only-label">{t('shell.nav.home')}</h1>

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

        <StoryRail />

        {/* The scam warning stays on Home, in plain sight and not behind a menu. It is one short line; the link opens the page with the rules. */}
        <aside aria-label={t('feed.notice.label')} className="flex items-start gap-2.5 bg-white px-3 py-2.5">
          <Fa name="shield-check" className="mt-px flex-none text-xl text-ptGreen-600" />
          <p className="m-0 min-w-0 flex-1 text-[13px] leading-[18px] text-ink">
            {t('feed.notice.line')}{' '}
            <Link to={paths.safety} aria-label={t('feed.notice.learnMoreLabel')} className="whitespace-nowrap font-bold text-ptGreen-600 underline underline-offset-2">
              {t('feed.notice.learnMore')}
            </Link>
          </p>
        </aside>

        <div className="flex flex-col gap-2">
          {feed.isPending && (
            <>
              <Skeleton className="h-44 rounded-none bg-white" />
              <Skeleton className="h-56 rounded-none bg-white" />
            </>
          )}
          {feed.isError && <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />}
          {feed.isSuccess && posts.length === 0 && <EmptyState body={t('feed.empty')} />}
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
