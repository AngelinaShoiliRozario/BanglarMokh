import type { Post } from '@banglarmokh/contracts';
import { ThumbsUp } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { CommentsSheet } from '@/components/comments/CommentsSheet';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { mediaSrc } from '@/lib/api/http';
import { useDeletePost, useToggleLike } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock, compactNumber } from '@/lib/format';
import { gridLayout, postImages, postVideo } from '@/lib/media';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { MediaGrid, PictureStack, type GridPicture } from './MediaGrid';
import { PostAuthorRow, PostBadges } from './parts';
import { SharePostSheet } from './SharePostSheet';

/** Pictures and video that are not on the server yet (the preview of a new post). They are blob: addresses made by this browser. */
export interface PreviewMedia {
  pictures: GridPicture[];
  video: { src: string; width: number | null; height: number | null; durationSec: number | null } | null;
}

interface PostCardProps {
  post: Post;
  className?: string;
  /** On the post page itself: the text and photos are not links, every photo is shown in full, and "Comment" jumps to the comment bar. */
  detail?: boolean;
  /** The post as it will look, built from what is on the create-post screen. The caller makes it unclickable (`inert`). */
  preview?: PreviewMedia;
}

/** The three buttons under a post, like Facebook's: equal width, 40px high, a grey label with a line icon, square-ish 6px corners. */
const ACTION =
  'flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-1 text-[15px] font-semibold leading-5 transition-colors hover:bg-slate-100 active:bg-slate-200';

/**
 * One post, drawn like a Facebook post: a white box that runs edge to edge (the grey page shows between two posts),
 * the person on top, the words, the photos in a grid that touches the edges, the counts, a thin line and three equal buttons.
 * The green of the app replaces Facebook's blue.
 */
export function PostCard({ post, className, detail = false, preview }: PostCardProps) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const navigate = useNavigate();
  const like = useToggleLike();
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState(false);
  /** The comments panel: opened to read ("N comments") or to write (the "Comment" button, which puts the cursor in the bar). */
  const [comments, setComments] = useState<'read' | 'write' | null>(null);

  const isHelp = post.kind === 'help';
  const isMine = post.author.id === meId;
  const liked = post.viewer.liked;
  const video = postVideo(post.media);

  const pictures: GridPicture[] = preview
    ? preview.pictures
    : postImages(post.media).flatMap((m) => {
        const src = mediaSrc(m.url);
        return src ? [{ src, width: m.width, height: m.height }] : [];
      });
  const videoSrc = video ? mediaSrc(video.url) : null;
  const videoView = preview ? preview.video : video && videoSrc ? { src: videoSrc, width: video.width, height: video.height, durationSec: video.durationSec } : null;
  const withVideo = videoView !== null;

  const counts: ReactNode[] = [];
  if (withVideo && post.viewCount > 0) counts.push(<span key="views">{t('common.count.views', { value: compactNumber(post.viewCount) })}</span>);
  if (post.replyCount > 0) {
    const text = t('common.count.comments', { count: post.replyCount });
    counts.push(
      detail ? (
        <span key="comments">{text}</span>
      ) : (
        <button key="comments" type="button" onClick={() => setComments('read')} className="hover:underline">
          {text}
        </button>
      ),
    );
  }
  if (post.shareCount > 0) counts.push(<span key="shares">{t('common.count.shares', { count: post.shareCount })}</span>);
  const showCounts = !isHelp && (post.likeCount > 0 || counts.length > 0);

  return (
    <article className={cn('bg-white', className)}>
      <PostAuthorRow
        post={post}
        trailing={
          <button
            type="button"
            aria-label={t('post.options')}
            onClick={() => setMenu(true)}
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-muted-2 transition-colors hover:bg-slate-100"
          >
            <Fa name="ellipsis" fill="currentColor" strokeWidth={0} className="text-xl" />
          </button>
        }
      />

      <PostBadges post={post} />

      {post.text && (
        <p className={cn('m-0 whitespace-pre-wrap break-words px-3 text-[15px] leading-5 text-ink', pictures.length > 0 || withVideo ? 'pb-3' : 'pb-3.5')}>
          {detail ? (
            post.text
          ) : (
            <Link to={paths.post(post.id)} className="block">
              {post.text}
            </Link>
          )}
        </p>
      )}

      {pictures.length > 0 &&
        (detail ? (
          <PictureStack pictures={pictures} author={post.author.name} />
        ) : (
          <Link to={paths.post(post.id)} aria-label={t('post.openPhotos', { count: pictures.length })} className="block">
            <MediaGrid pictures={pictures} author={post.author.name} />
          </Link>
        ))}

      {videoView && (
        <Link to={paths.video(post.id)} aria-label={t('post.video', { time: clock(videoView.durationSec ?? 0) })} className="relative block overflow-hidden bg-night-3" style={{ aspectRatio: String(videoRatio(videoView)) }}>
          <video src={`${videoView.src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" className="absolute inset-0 block h-full w-full object-cover" />
          <span className="absolute left-1/2 top-1/2 -ml-8 -mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-ptGreen-600">
            <Fa name="play" className="text-[26px]" />
          </span>
          {videoView.durationSec != null && (
            <span className="absolute bottom-3 right-3 flex h-[26px] items-center rounded-[13px] bg-black/60 px-2.5 text-xs font-bold text-white">{clock(videoView.durationSec)}</span>
          )}
        </Link>
      )}

      {showCounts && (
        <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-[14px] leading-5 text-muted-2">
          <span className="min-w-0">
            {post.likeCount > 0 && (
              <span role="img" aria-label={t('common.count.helpful', { count: post.likeCount })} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full bg-ptGreen-600 text-white">
                  <ThumbsUp size={10} strokeWidth={3} fill="currentColor" />
                </span>
                <span aria-hidden="true">{compactNumber(post.likeCount)}</span>
              </span>
            )}
          </span>
          <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-1.5">
            {counts.map((node, i) => (
              <Fragment key={i}>
                {i > 0 && <span aria-hidden="true">·</span>}
                {node}
              </Fragment>
            ))}
          </span>
        </div>
      )}

      {!isHelp && (
        <div className={cn('mx-3 flex gap-1 border-t border-line-2 py-0.5', !showCounts && 'mt-0.5')}>
          <button type="button" aria-pressed={liked} onClick={() => like.mutate({ id: post.id, liked })} className={cn(ACTION, liked ? 'text-ptGreen-600' : 'text-muted-2')}>
            <Fa name="thumbs-up" regular={!liked} className="text-xl" />
            <span className="truncate">{t('post.helpful')}</span>
          </button>
          <button
            type="button"
            aria-haspopup={detail ? undefined : 'dialog'}
            onClick={() => (detail ? document.getElementById('reply-input')?.focus() : setComments('write'))}
            className={cn(ACTION, 'text-muted-2')}
          >
            <Fa name="comment" regular className="text-xl" />
            <span className="truncate">{t('post.comment')}</span>
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => setShare(true)} className={cn(ACTION, 'text-muted-2')}>
            <Fa name="paper-plane" className="text-xl" />
            <span className="truncate">{t('post.share.button')}</span>
          </button>
        </div>
      )}

      {isHelp && !detail && (
        <div className="px-3 pb-3">
          {post.solved && post.solution ? (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setComments('read')}
              className="flex w-full flex-col gap-0.5 rounded-lg border border-brand-edge bg-brand-tint-2 px-3 py-2.5 text-left"
            >
              <span className="text-[12px] font-semibold uppercase leading-4 text-ptGreen-700">{t('post.bestAnswer', { name: post.solution.author.name })}</span>
              <span className="text-[14px] leading-5 text-ink">{post.solution.text}</span>
            </button>
          ) : (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setComments('read')}
              className="flex h-11 w-full items-center justify-between gap-2 rounded-lg bg-slate-100 px-3 text-left text-[15px] font-semibold text-ink transition-colors hover:bg-slate-200"
            >
              <span>{post.solved ? t('post.answersSolved', { count: post.replyCount }) : t('post.answersOpen', { count: post.replyCount })}</span>
              <Fa name="chevron-right" strokeWidth={2.4} className="text-lg text-muted-2" />
            </button>
          )}
        </div>
      )}

      {!preview && (
        <>
          <CommentsSheet post={comments ? post : null} write={comments === 'write'} onClose={() => setComments(null)} />
          <SharePostSheet post={share ? post : null} onClose={() => setShare(false)} />
          <PostMenu post={post} mine={isMine} open={menu} onClose={() => setMenu(false)} onReport={() => navigate(paths.report('post', post.id))} />
        </>
      )}
    </article>
  );
}

/** The shape of a video in the feed: its own shape, but never taller than 5:4 or wider than about 2:1, like a single photo. */
function videoRatio(v: { width: number | null; height: number | null }): number {
  const layout = gridLayout([v]);
  return layout?.kind === 'single' ? layout.ratio : 4 / 3;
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
