import type { Post, Reply } from '@banglarmokh/contracts';
import { CircleCheckBig, Ellipsis } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { CommentSkeleton } from '@/components/comments/CommentSkeleton';
import { CommentComposer, CommentList, useComments } from '@/components/comments/Comments';
import { Screen } from '@/components/layout/Screen';
import { PostCard, PostMenu } from '@/components/post/PostCard';
import { IconButton, IconLink } from '@/components/ui/IconButton';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { TopBar } from '@/components/ui/TopBar';
import { ApiError } from '@/lib/api/http';
import { usePost } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

/** Screen 8: one post with all its photos and all its comments. For a question it shows the answers, the Helpful buttons and "Mark as solution". */
export function PostDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const post = usePost(id);

  if (post.isPending) {
    return (
      <Screen className="bg-page">
        <TopBar title={t('post.detail.titlePost')} arrow className="h-[75px]" />
        <Loading />
      </Screen>
    );
  }
  if (post.isError || !me) {
    const gone = post.error instanceof ApiError && post.error.status === 404;
    return (
      <Screen className="bg-page">
        <TopBar title={t('post.detail.titlePost')} arrow className="h-[75px]" />
        {gone ? <EmptyState body={t('post.detail.gone')} /> : <ErrorState error={post.error} onRetry={() => void post.refetch()} />}
      </Screen>
    );
  }
  return <PostPage post={post.data} meId={me.id} />;
}

function PostPage({ post: p, meId }: { post: Post; meId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const c = useComments(p);
  const isHelp = p.kind === 'help';
  const mine = p.author.id === meId;
  const title = isHelp ? (mine ? t('post.detail.titleOwnHelp') : t('post.detail.titleHelp')) : t('post.detail.titlePost');

  return (
    <Screen className="bg-page">
      <TopBar
        title={title}
        arrow
        className="h-[75px]"
        right={
          mine ? (
            <IconButton label={t('post.options')} onClick={() => setMenu(true)}>
              <Ellipsis size={20} aria-hidden="true" />
            </IconButton>
          ) : (
            <IconLink to={paths.report('post', p.id)} label={t('post.report')}>
              <Ellipsis size={20} aria-hidden="true" />
            </IconLink>
          )
        }
      />

      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-3 pt-2 [&>*]:flex-none">
        {isHelp && <Banner post={p} mine={mine} replies={c.items} />}

        <PostCard post={p} detail />

        <section aria-labelledby="replies-title" className="bg-white px-3 pb-5 pt-3">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="replies-title" className="m-0 text-[17px] font-bold text-ink">
              {isHelp ? t('post.detail.answers', { count: p.replyCount }) : t('post.detail.comments', { count: p.replyCount })}
            </h2>
            {isHelp && c.threads.length > 1 && <span className="text-[13px] font-semibold text-muted-2">{t('post.detail.sortHelpful')}</span>}
          </div>

          {c.replies.isPending && <CommentSkeleton />}
          {c.replies.isError && <ErrorState error={c.replies.error} onRetry={() => void c.replies.refetch()} />}
          {c.replies.isSuccess && c.threads.length === 0 && (
            <p className="m-0 px-6 py-6 text-center text-[15px] text-muted">{isHelp ? t('post.detail.none') : t('post.comments.none')}</p>
          )}
          {c.threads.length > 0 && <CommentList post={p} threads={c.threads} meId={meId} open={c.open} onToggle={c.toggle} onReply={c.setTarget} focusId={c.focusId} />}
        </section>
      </main>

      <CommentComposer post={p} target={c.target} onClearTarget={c.clearTarget} onSent={c.onSent} inputId="reply-input" />
      <PostMenu post={p} mine={mine} open={menu} onClose={() => setMenu(false)} onReport={() => navigate(paths.report('post', p.id))} onDeleted={() => navigate(paths.home, { replace: true })} />
    </Screen>
  );
}

/** "Not solved yet" (white) or "Solved" (green) box above a question. */
function Banner({ post, mine, replies }: { post: Post; mine: boolean; replies: readonly Reply[] }) {
  const { t } = useTranslation();
  const solver = post.solution?.author.name ?? replies.find((r) => r.isSolution)?.author.name ?? '';
  const solved = post.solved;
  const text = solved
    ? mine
      ? t('post.detail.bannerSolvedOwner', { name: solver })
      : t('post.detail.bannerSolved', { name: solver })
    : mine
      ? t('post.detail.bannerOpenOwner')
      : t('post.detail.bannerOpen');
  return (
    <div role="status" className={cn('mx-3 flex flex-none items-center gap-2.5 rounded-lg px-3.5 py-3 text-[14px] font-semibold leading-5', solved ? 'bg-brand text-white' : 'bg-white text-muted')}>
      <CircleCheckBig size={20} strokeWidth={2.4} className="flex-none" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}
