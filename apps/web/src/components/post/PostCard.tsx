import type { Post } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { mediaSrc } from '@/lib/api/http';
import { useCreateReply, useDeletePost, useToggleLike } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock, compactNumber } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { PostBadges, usePostMeta } from './parts';
import { SharePostSheet } from './SharePostSheet';

interface PostCardProps {
  post: Post;
  className?: string;
  /** On the post page itself: the text and photo are not links, and "Comment" jumps to the reply box. */
  detail?: boolean;
}

/** The three buttons under a post: 44px high, share the row equally (design). */
const ACTION = 'flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-bold transition hover:bg-slate-50';

/** One post, drawn like the design: a white card with round corners, the picture runs edge to edge, and three buttons under it. */
export function PostCard({ post, className, detail = false }: PostCardProps) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const navigate = useNavigate();
  const like = useToggleLike();
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const meta = usePostMeta(post);
  const isHelp = post.kind === 'help';
  const isMine = post.author.id === meId;
  const media = post.media;
  const src = media ? mediaSrc(media.url) : null;
  const liked = post.viewer.liked;
  const profile = paths.profile(post.author.id, meId);

  return (
    <article className={cn('mx-3 overflow-hidden rounded-[20px] bg-white', className)}>
      <div className="flex items-center gap-2.5 pb-2.5 pl-3.5 pr-1.5 pt-3">
        <Link to={profile} aria-label={t('post.openProfile', { name: post.author.name })} className="flex-none">
          <Avatar user={post.author} size={42} />
        </Link>
        <div className="min-w-0 flex-1">
          <h4 className="m-0 truncate text-[15px] font-bold text-ink">
            <Link to={profile}>{post.author.name}</Link>
            {post.group && (
              <>
                {' '}
                <span className="font-medium text-muted-2">{t('post.in')}</span> <Link to={paths.group(post.group.id)}>{post.group.name}</Link>
              </>
            )}
          </h4>
          <p className="m-0 truncate text-xs text-muted-2">{meta}</p>
        </div>
        <button
          type="button"
          aria-label={t('post.options')}
          onClick={() => setMenu(true)}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-muted transition hover:bg-slate-100"
        >
          <Fa name="ellipsis" fill="currentColor" strokeWidth={0} className="text-xl" />
        </button>
      </div>

      <PostBadges post={post} feed />

      <p className="m-0 whitespace-pre-wrap break-words px-3.5 pb-3 text-[15px] leading-[22px] text-ink">
        {detail ? (
          post.text
        ) : (
          <Link to={paths.post(post.id)} className="block">
            {post.text}
          </Link>
        )}
      </p>

      {media?.type === 'image' &&
        src &&
        (detail ? (
          <img src={src} alt={t('post.photoAlt', { name: post.author.name })} decoding="async" className="block max-h-[420px] w-full object-cover" />
        ) : (
          <Link to={paths.post(post.id)} className="block">
            <img src={src} alt={t('post.photoAlt', { name: post.author.name })} loading="lazy" decoding="async" className="block h-[300px] w-full object-cover" />
          </Link>
        ))}
      {media?.type === 'video' && src && (
        <Link to={paths.video(post.id)} aria-label={t('post.video', { time: clock(media.durationSec ?? 0) })} className="relative block h-[330px] bg-night-3">
          <video src={`${src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" className="block h-full w-full object-cover" />
          <span className="absolute left-1/2 top-1/2 -ml-8 -mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-ptGreen-600">
            <Fa name="play" className="text-[26px]" />
          </span>
          {media.durationSec != null && (
            <span className="absolute bottom-3 right-3 flex h-[26px] items-center rounded-[13px] bg-black/60 px-2.5 text-xs font-bold text-white">{clock(media.durationSec)}</span>
          )}
        </Link>
      )}

      {!isHelp && (
        <>
          <div className="flex items-center justify-between gap-3 px-3.5 pb-2 pt-2.5 text-[13px] text-muted-2">
            <span>{t('common.count.helpful', { count: post.likeCount })}</span>
            {media?.type === 'video' ? (
              <span>{t('common.count.views', { value: compactNumber(post.viewCount) })}</span>
            ) : detail ? (
              <span>
                {t('post.commentsShares', {
                  comments: t('common.count.comments', { count: post.replyCount }),
                  shares: t('common.count.shares', { count: post.shareCount }),
                })}
              </span>
            ) : (
              <Link to={paths.post(post.id)}>{t('common.count.comments', { count: post.replyCount })}</Link>
            )}
          </div>

          <div className="flex border-t border-line-3 px-1.5 py-0.5">
            <button type="button" aria-pressed={liked} onClick={() => like.mutate({ id: post.id, liked })} className={cn(ACTION, liked ? 'text-ptGreen-600' : 'text-muted')}>
              <Fa name="thumbs-up" regular={!liked} className="text-xl" />
              {t('post.helpful')}
            </button>
            {media?.type === 'video' ? (
              <Link to={paths.video(post.id)} className={cn(ACTION, 'text-muted')}>
                <Fa name="comment" regular className="text-xl" />
                {t('post.comment')}
              </Link>
            ) : (
              <button
                type="button"
                aria-expanded={detail ? undefined : commenting}
                onClick={() => (detail ? document.getElementById('reply-input')?.focus() : setCommenting((v) => !v))}
                className={cn(ACTION, 'text-muted')}
              >
                <Fa name="comment" regular className="text-xl" />
                {t('post.comment')}
              </button>
            )}
            <button type="button" onClick={() => setShare(true)} className={cn(ACTION, 'text-muted')}>
              <Fa name="paper-plane" className="text-xl" />
              {t('post.share.button')}
            </button>
          </div>
          {commenting && <InlineComment postId={post.id} onDone={() => setCommenting(false)} />}
        </>
      )}

      {isHelp && !post.solved && (
        <Link to={paths.post(post.id)} className="mx-3 mb-3 flex h-12 items-center justify-between rounded-[14px] bg-page px-3.5 text-sm font-bold text-ink">
          <span>{t('post.answersOpen', { count: post.replyCount })}</span>
          <Fa name="chevron-right" strokeWidth={2.4} className="text-lg text-muted" />
        </Link>
      )}
      {isHelp && post.solved && (
        <Link to={paths.post(post.id)} className="mx-3 mb-3.5 flex flex-col gap-1 rounded-[14px] border border-brand-edge bg-brand-tint-2 px-3.5 py-3">
          {post.solution ? (
            <>
              <div className="text-xs font-extrabold uppercase text-ptGreen-600">{t('post.bestAnswer', { name: post.solution.author.name })}</div>
              <div className="text-sm leading-5 text-ink">{post.solution.text}</div>
            </>
          ) : (
            <div className="text-sm font-bold text-ink">{t('post.answersSolved', { count: post.replyCount })}</div>
          )}
        </Link>
      )}

      <SharePostSheet post={share ? post : null} onClose={() => setShare(false)} />
      <PostMenu post={post} mine={isMine} open={menu} onClose={() => setMenu(false)} onReport={() => navigate(paths.report('post', post.id))} />
    </article>
  );
}

function InlineComment({ postId, onDone }: { postId: string; onDone: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const reply = useCreateReply(postId);
  const submit = () => {
    const value = text.trim();
    if (!value || reply.isPending) return;
    reply.mutate(value, {
      onSuccess: () => {
        toast.show(t('post.commentSent'));
        setText('');
        onDone();
      },
      onError: (e) => toast.error(errorText(e)),
    });
  };
  return (
    <form
      className="flex gap-2 px-3 pb-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={`c-${postId}`} className="sr-only-label">
        {t('post.commentLabel')}
      </label>
      <input
        id={`c-${postId}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        autoFocus
        placeholder={t('post.commentPlaceholder')}
        className="h-11 min-w-0 flex-1 rounded-[22px] border-0 bg-page px-4 text-sm text-ink outline-hidden placeholder:text-muted-2 focus-visible:ring-2 focus-visible:ring-ptGreen-600"
      />
      <button
        type="submit"
        disabled={!text.trim() || reply.isPending}
        className="h-11 rounded-[22px] bg-ptGreen-600 px-4 text-sm font-bold text-white disabled:opacity-50"
      >
        {t('common.send')}
      </button>
    </form>
  );
}

export function PostMenu({ post, mine, open, onClose, onReport, onDeleted }: { post: Post; mine: boolean; open: boolean; onClose: () => void; onReport: () => void; onDeleted?: () => void }) {
  const { t } = useTranslation();
  const del = useDeletePost();
  const [confirm, setConfirm] = useState(false);
  const close = () => {
    setConfirm(false);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={t('post.options')}>
      {mine ? (
        confirm ? (
          <div className="flex flex-col gap-3">
            <h3 className="m-0 pr-12 text-[21px] font-extrabold text-ink" aria-hidden="true">
              {t('post.deleteTitle')}
            </h3>
            <p className="m-0 text-sm leading-5 text-muted">{t('post.deleteBody')}</p>
            <div className="flex gap-2.5 pt-1">
              <Button variant="soft" size="lg" className="flex-1" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                size="lg"
                className="flex-1"
                loading={del.isPending}
                onClick={() =>
                  del.mutate(post.id, {
                    onSuccess: () => {
                      toast.show(t('post.deleted'));
                      close();
                      onDeleted?.();
                    },
                    onError: (e) => toast.error(errorText(e)),
                  })
                }
              >
                {t('common.delete')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="pt-6">
            <Button variant="soft" size="lg" full onClick={() => setConfirm(true)} className="justify-start text-danger">
              {t('common.delete')}
            </Button>
          </div>
        )
      ) : (
        <div className="pt-6">
          <Button
            variant="soft"
            size="lg"
            full
            className="justify-start"
            onClick={() => {
              close();
              onReport();
            }}
          >
            {t('post.report')}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
