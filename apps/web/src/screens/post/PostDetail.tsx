import type { Post, Reply } from '@banglarmokh/contracts';
import { CircleCheckBig, Ellipsis } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { PostCard, PostMenu } from '@/components/post/PostCard';
import { PostAuthorRow, PostBadges } from '@/components/post/parts';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { IconButton, IconLink } from '@/components/ui/IconButton';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { ApiError, mediaSrc } from '@/lib/api/http';
import { useCreateReply, useMarkSolution, usePost, useReplies, useToggleHelpful } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock, relativeTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { sortReplies } from '@/lib/replies';
import { useSession } from '@/lib/session';

/** Screen 8: one post. For a question it shows the answers, the Helpful buttons and "Mark as solution". */
export function PostDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const navigate = useNavigate();
  const post = usePost(id);
  const replies = useReplies(id);
  const [menu, setMenu] = useState(false);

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

  const p = post.data;
  const isHelp = p.kind === 'help';
  const mine = p.author.id === me.id;
  const list = sortReplies(replies.data?.items ?? [], isHelp);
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

      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-3 pt-2.5">
        {isHelp && <Banner post={p} mine={mine} replies={replies.data?.items ?? []} />}

        {isHelp ? <Question post={p} /> : <PostCard post={p} detail className="flex-none" />}

        <section aria-labelledby="replies-title" className="flex flex-none items-center justify-between px-4 pt-1.5">
          <h2 id="replies-title" className="m-0 text-[15px] font-extrabold">
            {isHelp ? t('post.detail.answers', { count: p.replyCount }) : t('post.detail.comments', { count: p.replyCount })}
          </h2>
          {isHelp && list.length > 1 && <span className="text-[13px] font-semibold text-muted">{t('post.detail.sortHelpful')}</span>}
        </section>

        {replies.isPending && <Loading />}
        {replies.isError && <ErrorState error={replies.error} onRetry={() => void replies.refetch()} />}
        {replies.isSuccess && list.length === 0 && <p className="m-0 flex-none px-6 py-4 text-center text-[14px] text-muted">{t('post.detail.none')}</p>}

        <ul className="m-0 flex flex-none list-none flex-col gap-2.5 p-0">
          {list.map((r) => (
            <li key={r.id} className="mx-3">
              <ReplyItem post={p} reply={r} meId={me.id} />
            </li>
          ))}
        </ul>
      </main>

      <ReplyComposer postId={p.id} help={isHelp} />
      <PostMenu post={p} mine={mine} open={menu} onClose={() => setMenu(false)} onReport={() => navigate(paths.report('post', p.id))} onDeleted={() => navigate(paths.home, { replace: true })} />
    </Screen>
  );
}

/** "Not solved yet" (white) or "Solved" (green) card above a question. */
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
    <div role="status" className={cn('mx-3 flex flex-none items-center gap-2.5 rounded-[14px] px-3.5 py-3 text-[14px] font-bold leading-5', solved ? 'bg-brand text-white' : 'bg-white text-muted')}>
      <CircleCheckBig size={20} strokeWidth={2.4} className="flex-none" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

/** The question itself (help posts). */
function Question({ post }: { post: Post }) {
  const { t } = useTranslation();
  const src = post.media ? mediaSrc(post.media.url) : null;
  return (
    <article className="mx-3 flex-none rounded-[20px] bg-white p-3.5">
      <PostAuthorRow post={post} flush />
      <PostBadges post={post} flush />
      <p className="m-0 mt-3 whitespace-pre-wrap break-words text-[16px] leading-6">{post.text}</p>
      {post.media?.type === 'image' && src && <img src={src} alt={t('post.photoAlt', { name: post.author.name })} decoding="async" className="mt-3 block max-h-[420px] w-full rounded-2xl object-cover" />}
      {post.media?.type === 'video' && src && (
        <Link to={paths.video(post.id)} className="mt-3 flex h-12 items-center justify-center rounded-2xl bg-page text-[14px] font-bold text-brand">
          {t('post.video', { time: clock(post.media.durationSec ?? 0) })}
        </Link>
      )}
    </article>
  );
}

function ReplyItem({ post, reply, meId }: { post: Post; reply: Reply; meId: string }) {
  const { t, i18n } = useTranslation();
  const helpful = useToggleHelpful(post.id);
  const mark = useMarkSolution(post.id);
  const [confirm, setConfirm] = useState(false);
  const isHelp = post.kind === 'help';
  const isMine = reply.author.id === meId;
  const canMark = isHelp && post.author.id === meId && !post.solved && !isMine;

  const onMark = () =>
    mark.mutate(reply, {
      onSuccess: () => setConfirm(false),
      onError: (e) => {
        setConfirm(false);
        toast.error(errorText(e));
      },
    });

  return (
    <div className={cn('flex flex-col gap-2.5 rounded-[18px] border-[1.5px] bg-white p-3.5', reply.isSolution ? 'border-brand' : 'border-white')}>
      <div className="flex items-center gap-2.5">
        <Link to={paths.profile(reply.author.id, meId)} aria-label={t('post.openProfile', { name: reply.author.name })} className="flex-none">
          <Avatar user={reply.author} size={36} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-bold">
            {reply.author.name}
            {isMine && <span className="ml-1 font-medium text-muted-2">{t('post.detail.youTag')}</span>}
          </div>
          <div className="text-[12px] text-muted-2">{relativeTime(reply.createdAt, t, i18n.language)}</div>
        </div>
        {reply.isSolution && <span className="flex h-[26px] flex-none items-center rounded-[13px] bg-brand px-2.5 text-[11px] font-extrabold text-white">{t('post.detail.solution')}</span>}
      </div>
      <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-[22px]">{reply.text}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={reply.viewerHelpful}
          aria-label={reply.viewerHelpful ? t('post.detail.helpfulOn') : undefined}
          onClick={() => helpful.mutate({ replyId: reply.id, helpful: reply.viewerHelpful })}
          className={cn('h-9 rounded-full px-3 text-[13px] font-bold', reply.viewerHelpful ? 'bg-brand-tint text-brand' : 'bg-page text-muted')}
        >
          {t('post.detail.helpful', { count: reply.helpfulCount })}
        </button>
        <span className="ml-auto flex items-center gap-1">
          {canMark && (
            <button type="button" onClick={() => setConfirm(true)} className="h-9 rounded-full border-[1.5px] border-brand bg-white px-3 text-[13px] font-extrabold text-brand">
              {t('post.detail.markSolution')}
            </button>
          )}
          {!isMine && (
            <Link to={paths.report('reply', reply.id)} className="flex h-9 items-center px-2 text-[12px] font-semibold text-muted-2">
              {t('post.detail.reportReply')}
            </Link>
          )}
        </span>
      </div>

      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('post.detail.confirmTitle')}
        body={t('post.detail.confirmBody', { name: reply.author.name })}
        confirm={t('post.detail.confirmYes')}
        busy={mark.isPending}
        onConfirm={onMark}
      />
    </div>
  );
}

function ReplyComposer({ postId, help }: { postId: string; help: boolean }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const reply = useCreateReply(postId);
  const [text, setText] = useState('');
  const clean = text.trim();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || reply.isPending) return;
    reply.mutate(clean, {
      onSuccess: () => setText(''),
      onError: (error) => toast.error(errorText(error)),
    });
  };

  if (!me) return null;
  return (
    <form onSubmit={onSubmit} className="flex flex-none items-center gap-2 border-t border-line bg-white px-3 pb-[max(22px,env(safe-area-inset-bottom))] pt-2.5">
      <Avatar user={me} size={36} />
      <label htmlFor="reply-input" className="sr-only-label">
        {t('post.detail.replyLabel')}
      </label>
      <input
        id="reply-input"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder={help ? t('post.detail.replyPlaceholder') : t('post.commentPlaceholder')}
        autoComplete="off"
        className="h-11 min-w-0 flex-1 rounded-full bg-page px-4 text-[14px] outline-none"
      />
      <button
        type="submit"
        aria-label={t('post.detail.sendReply')}
        disabled={!clean || reply.isPending}
        className="on-dark flex h-11 w-11 flex-none items-center justify-center rounded-full bg-brand text-white disabled:bg-brand-disabled"
      >
        <SendIcon />
      </button>
    </form>
  );
}

/** Paper plane, 18px, thicker line like the design. */
function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}
