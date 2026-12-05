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
import { usePostMeta } from './parts';
import { SharePostSheet } from './SharePostSheet';

interface PostCardProps {
  post: Post;
  className?: string;
  /** On the post page itself: the text and photo are not links, and "Comment" jumps to the reply box. */
  detail?: boolean;
}

/** The small coloured label at the top right of a post (design: "🆘 NIF & AIMA Help", "🏠 Room / Seat Share", "🇵🇹 Community"). */
function useTag(post: Post): { label: string; className: string } {
  const { t } = useTranslation();
  const topic = post.topic ? t(`common.topics.${post.topic}`) : null;
  if (post.kind === 'help') return { label: `🆘 ${topic ?? t('post.askBadge')}`, className: 'border-red-200 bg-red-50 text-ptRed-600' };
  if (post.topic === 'housing') return { label: `🏠 ${topic}`, className: 'border-amber-200 bg-amber-50 text-amber-700' };
  if (topic) return { label: topic, className: 'border-purple-200 bg-purple-50 text-purple-700' };
  return { label: `🇵🇹 ${t('post.community')}`, className: 'border-emerald-200 bg-emerald-50 text-ptGreen-700' };
}

/** One post, drawn like the design: white band between two thin lines, 14px padding, three buttons under it. */
export function PostCard({ post, className, detail = false }: PostCardProps) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const navigate = useNavigate();
  const like = useToggleLike();
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const meta = usePostMeta(post);
  const tag = useTag(post);
  const isHelp = post.kind === 'help';
  const isMine = post.author.id === meId;
  const media = post.media;
  const src = media ? mediaSrc(media.url) : null;
  const liked = post.viewer.liked;

  return (
    <article className={cn('space-y-2.5 border-y border-slate-200 bg-white p-3.5', className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to={paths.profile(post.author.id, meId)} aria-label={t('post.openProfile', { name: post.author.name })} className="flex-none">
            <Avatar user={post.author} size={40} className="rounded-full border border-slate-200" />
          </Link>
          <div className="min-w-0">
            <h4 className="m-0 truncate text-sm font-bold text-slate-900">
              <Link to={paths.profile(post.author.id, meId)}>{post.author.name}</Link>
              {post.group && (
                <>
                  {' '}
                  <span className="font-medium text-slate-500">{t('post.in')}</span> <Link to={paths.group(post.group.id)}>{post.group.name}</Link>
                </>
              )}
            </h4>
            <p className="m-0 truncate text-[11px] text-slate-500">{meta}</p>
          </div>
        </div>
        <div className="flex flex-none items-center gap-1">
          <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold', tag.className)}>{tag.label}</span>
          <button
            type="button"
            aria-label={t('post.options')}
            onClick={() => setMenu(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
          >
            <Fa name="ellipsis" />
          </button>
        </div>
      </div>

      <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800 sm:text-sm">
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
          <img src={src} alt={t('post.photoAlt', { name: post.author.name })} decoding="async" className="block max-h-[420px] w-full rounded-2xl border border-slate-100 object-cover" />
        ) : (
          <Link to={paths.post(post.id)} className="block">
            <img src={src} alt={t('post.photoAlt', { name: post.author.name })} loading="lazy" decoding="async" className="block h-48 w-full rounded-2xl border border-slate-100 object-cover" />
          </Link>
        ))}
      {media?.type === 'video' && src && (
        <Link
          to={paths.video(post.id)}
          aria-label={t('post.video', { time: clock(media.durationSec ?? 0) })}
          className="group relative block overflow-hidden rounded-2xl border border-slate-200 bg-slate-900"
        >
          <video src={`${src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" className="h-48 w-full object-cover brightness-90 transition duration-300" />
          <span className="absolute inset-0 flex flex-col items-center justify-center bg-black/25">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-ptRed-600 shadow-lg transition group-hover:scale-110">
              <Fa name="play" className="ml-0.5 text-lg" />
            </span>
          </span>
          {media.durationSec != null && <span className="absolute bottom-2 right-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white">{clock(media.durationSec)}</span>}
        </Link>
      )}

      {!isHelp && (
        <>
          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
            <span>
              <Fa name="thumbs-up" className="mr-1 text-ptGreen-600" /> {t('common.count.helpful', { count: post.likeCount })}
            </span>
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

          <div className="grid grid-cols-3 gap-1 border-t border-slate-100 pt-2 text-xs font-semibold">
            <button
              type="button"
              aria-pressed={liked}
              onClick={() => like.mutate({ id: post.id, liked })}
              className={cn('flex items-center justify-center gap-1.5 rounded-xl py-1.5 transition', liked ? 'bg-emerald-50 text-ptGreen-600' : 'text-slate-600 hover:bg-slate-50')}
            >
              {liked ? <Fa name="thumbs-up" /> : <Fa name="thumbs-up" regular />}
              {t('post.helpful')}
            </button>
            {media?.type === 'video' ? (
              <Link to={paths.video(post.id)} className="flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-slate-600 hover:bg-slate-50">
                <Fa name="comment" regular />
                {t('post.comment')}
              </Link>
            ) : (
              <button
                type="button"
                aria-expanded={detail ? undefined : commenting}
                onClick={() => (detail ? document.getElementById('reply-input')?.focus() : setCommenting((v) => !v))}
                className="flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-slate-600 hover:bg-slate-50"
              >
                <Fa name="comment" regular />
                {t('post.comment')}
              </button>
            )}
            <button type="button" onClick={() => setShare(true)} className="flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-slate-600 hover:bg-slate-50">
              <Fa name="share" />
              {t('post.share.button')}
            </button>
          </div>
          {commenting && <InlineComment postId={post.id} onDone={() => setCommenting(false)} />}
        </>
      )}

      {isHelp && !post.solved && (
        <Link to={paths.post(post.id)} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800">
          <span>{t('post.answersOpen', { count: post.replyCount })}</span>
          <Fa name="chevron-right" className="text-slate-500" />
        </Link>
      )}
      {isHelp && post.solved && (
        <Link to={paths.post(post.id)} className="flex flex-col gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
          {post.solution ? (
            <>
              <div className="text-[10px] font-extrabold uppercase text-ptGreen-700">{t('post.bestAnswer', { name: post.solution.author.name })}</div>
              <div className="text-xs leading-relaxed text-slate-800">{post.solution.text}</div>
            </>
          ) : (
            <div className="text-xs font-bold text-slate-800">{t('post.answersSolved', { count: post.replyCount })}</div>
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
      className="flex gap-1.5 rounded-2xl bg-slate-50 p-2.5"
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
        className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-ptGreen-600 focus:outline-hidden"
      />
      <button
        type="submit"
        disabled={!text.trim() || reply.isPending}
        className="rounded-full bg-ptGreen-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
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
            <h3 className="m-0 pr-10 text-base font-bold text-slate-900" aria-hidden="true">
              {t('post.deleteTitle')}
            </h3>
            <p className="m-0 text-xs leading-5 text-slate-600">{t('post.deleteBody')}</p>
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
