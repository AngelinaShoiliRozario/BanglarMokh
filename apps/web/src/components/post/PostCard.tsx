import type { Post } from '@banglarmokh/contracts';
import { ChevronRight, Ellipsis, Heart, MessageSquare, Play, Send } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { mediaSrc } from '@/lib/api/http';
import { useCreateReply, useDeletePost, useToggleLike } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock, compactNumber } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { PostAuthorRow, PostBadges } from './parts';
import { SharePostSheet } from './SharePostSheet';

interface PostCardProps {
  post: Post;
  className?: string;
  /** On the post page itself: the text and photo are not links, and "Comment" jumps to the reply box. */
  detail?: boolean;
}

export function PostCard({ post, className, detail = false }: PostCardProps) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const navigate = useNavigate();
  const like = useToggleLike();
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const isHelp = post.kind === 'help';
  const isMine = post.author.id === meId;
  const media = post.media;
  const src = media ? mediaSrc(media.url) : null;

  return (
    <article className={cn('mx-3 overflow-hidden rounded-card bg-white', className)}>
      <PostAuthorRow
        post={post}
        trailing={
          <IconButton label={t('post.options')} onClick={() => setMenu(true)}>
            <Ellipsis size={20} aria-hidden="true" />
          </IconButton>
        }
      />
      <PostBadges post={post} />

      <p className="m-0 whitespace-pre-wrap break-words px-3.5 pb-3 text-[15px] leading-[22px]">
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
        <Link
          to={paths.video(post.id)}
          aria-label={t('post.video', { time: clock(media.durationSec ?? 0) })}
          className="relative block h-[330px] bg-night-2"
        >
          <video src={`${src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" className="h-full w-full object-cover" />
          <span className="absolute left-1/2 top-1/2 -ml-8 -mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-white/90">
            <Play size={26} className="fill-brand text-brand" aria-hidden="true" />
          </span>
          {media.durationSec != null && (
            <span className="absolute bottom-3 right-3 flex h-[26px] items-center rounded-[13px] bg-black/60 px-2.5 text-[12px] font-bold text-white">{clock(media.durationSec)}</span>
          )}
        </Link>
      )}

      {!isHelp && (
        <>
          <div className="flex justify-between px-3.5 pb-2 pt-2.5 text-[13px] text-muted-2">
            <span>{t('common.count.likes', { count: post.likeCount })}</span>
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
              <Link to={paths.post(post.id)}>
                {t('post.commentsShares', {
                  comments: t('common.count.comments', { count: post.replyCount }),
                  shares: t('common.count.shares', { count: post.shareCount }),
                })}
              </Link>
            )}
          </div>
          <div className="flex border-t border-line-3 px-1.5 py-0.5">
            <button
              type="button"
              aria-pressed={post.viewer.liked}
              onClick={() => like.mutate({ id: post.id, liked: post.viewer.liked })}
              className={cn('flex h-11 flex-1 items-center justify-center gap-1.5 text-[14px] font-bold', post.viewer.liked ? 'text-danger' : 'text-muted')}
            >
              <Heart size={20} strokeWidth={2} className={cn(post.viewer.liked && 'fill-danger')} aria-hidden="true" />
              {t('post.like')}
            </button>
            {media?.type === 'video' ? (
              <Link to={paths.video(post.id)} className="flex h-11 flex-1 items-center justify-center gap-1.5 text-[14px] font-bold text-muted">
                <MessageSquare size={20} aria-hidden="true" />
                {t('post.comment')}
              </Link>
            ) : (
              <button
                type="button"
                aria-expanded={detail ? undefined : commenting}
                onClick={() => (detail ? document.getElementById('reply-input')?.focus() : setCommenting((v) => !v))}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 text-[14px] font-bold text-muted"
              >
                <MessageSquare size={20} aria-hidden="true" />
                {t('post.comment')}
              </button>
            )}
            <button type="button" onClick={() => setShare(true)} className="flex h-11 flex-1 items-center justify-center gap-1.5 text-[14px] font-bold text-muted">
              <Send size={20} aria-hidden="true" />
              {t('post.send')}
            </button>
          </div>
          {commenting && <InlineComment postId={post.id} onDone={() => setCommenting(false)} />}
        </>
      )}

      {isHelp && !post.solved && (
        <Link to={paths.post(post.id)} className="mx-3 mb-3 flex h-12 items-center justify-between rounded-[14px] bg-page px-3.5 text-[14px] font-bold">
          <span>{t('post.answersOpen', { count: post.replyCount })}</span>
          <ChevronRight size={18} strokeWidth={2.4} className="text-muted" aria-hidden="true" />
        </Link>
      )}
      {isHelp && post.solved && (
        <Link to={paths.post(post.id)} className="mx-3 mb-3.5 flex flex-col gap-1 rounded-[14px] border border-brand-line bg-brand-tint-2 px-3.5 py-3">
          {post.solution ? (
            <>
              <div className="text-[12px] font-extrabold uppercase text-brand">{t('post.bestAnswer', { name: post.solution.author.name })}</div>
              <div className="text-[14px] leading-5">{post.solution.text}</div>
            </>
          ) : (
            <div className="text-[14px] font-bold">{t('post.answersSolved', { count: post.replyCount })}</div>
          )}
        </Link>
      )}

      <SharePostSheet postId={share ? post.id : null} onClose={() => setShare(false)} />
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
        className="h-11 min-w-0 flex-1 rounded-full bg-page px-4 text-[14px] outline-none"
      />
      <Button type="submit" size="md" className="rounded-full px-4" disabled={!text.trim()} loading={reply.isPending}>
        {t('common.post')}
      </Button>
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
            <h2 className="m-0 text-[18px] font-extrabold" aria-hidden="true">
              {t('post.deleteTitle')}
            </h2>
            <p className="m-0 text-[14px] leading-5 text-muted">{t('post.deleteBody')}</p>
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
          <Button variant="soft" size="lg" full onClick={() => setConfirm(true)} className="justify-start text-danger">
            {t('common.delete')}
          </Button>
        )
      ) : (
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
      )}
    </Sheet>
  );
}

