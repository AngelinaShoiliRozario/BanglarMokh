import type { Post } from '@banglarmokh/contracts';
import { Bookmark, EllipsisVertical, Heart, MessageSquare, Play, RotateCcw, Send, Volume2, VolumeX } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { CommentsSheet } from '@/components/comments/CommentsSheet';
import { Screen } from '@/components/layout/Screen';
import { PostMenu } from '@/components/post/PostCard';
import { ProgressLine } from '@/components/post/ProgressLine';
import { SharePostSheet } from '@/components/post/SharePostSheet';
import { startPlayback, useVideoSound } from '@/components/post/useAutoPlay';
import { usePostMeta } from '@/components/post/parts';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { postsApi } from '@/lib/api/endpoints';
import { mediaSrc } from '@/lib/api/http';
import { useCreateReply, usePost, useToggleFollow, useToggleLike, useToggleSave } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { compactNumber } from '@/lib/format';
import { postVideo } from '@/lib/media';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { useVideoPrefs } from '@/lib/video-prefs';

/**
 * Screen 9: full-screen video with Like, Comments, Send, Save, Follow and a comment box.
 * It starts at once (the person tapped to open it), with the sound the person chose. A tap on the video pauses or plays it.
 * There is no big Play button: one thin line at the bottom of the video shows the place, and a finger on it moves the video.
 * When the video ends it stops (no loop) and a replay sign shows.
 */
export function VideoPlayer() {
  const { id } = useParams();
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const post = usePost(id);
  const like = useToggleLike();
  const save = useToggleSave();
  const follow = useToggleFollow();
  const reply = useCreateReply(id ?? '');
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);
  const begun = useRef(false);
  /** Was the video playing when the finger touched the line? Then it goes on after the finger leaves. */
  const resume = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [now, setNow] = useState(0);
  const [length, setLength] = useState(0);
  const [share, setShare] = useState(false);
  const [comments, setComments] = useState(false);
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState('');
  const sound = useVideoSound(video, post.isSuccess);

  if (post.isPending) {
    return (
      <Screen tone="none" className="on-dark bg-night text-white">
        <div className="p-2">
          <BackButton tone="glass" />
        </div>
        <Loading />
      </Screen>
    );
  }
  const p = post.data;
  const media = p ? postVideo(p.media) : null;
  if (post.isError || !me || !p || !media) {
    return (
      <Screen className="bg-white">
        <div className="p-2">
          <BackButton tone="tile" />
        </div>
        {post.isError ? <ErrorState error={post.error} onRetry={() => void post.refetch()} /> : <EmptyState body={t('post.player.notVideo')} />}
      </Screen>
    );
  }

  const src = mediaSrc(media.url);
  const mine = p.author.id === me.id;

  const start = () => {
    const el = video.current;
    if (!el) return;
    if (el.ended) el.currentTime = 0;
    startPlayback(el, () => undefined); // the browser refused: the video stays paused and a tap starts it
  };
  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused || el.ended) start();
    else el.pause();
  };
  const seek = (seconds: number) => {
    if (video.current) video.current.currentTime = seconds;
    setNow(seconds);
    setEnded(false);
  };

  const sendComment = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || reply.isPending) return;
    reply.mutate({ text }, {
      onSuccess: () => {
        setDraft('');
        toast.show(t('post.commentSent'));
      },
      onError: (error) => toast.error(errorText(error)),
    });
  };

  return (
    <Screen tone="none" className="on-dark overflow-hidden bg-night text-white">
      {src && (
        <video
          ref={video}
          src={src}
          playsInline
          preload="metadata"
          aria-label={t('post.photoAlt', { name: p.author.name })}
          className="absolute inset-0 h-full w-full bg-night object-contain"
          onPlay={() => {
            setPlaying(true);
            setEnded(false);
            if (!counted.current) {
              counted.current = true;
              postsApi.view(p.id).catch(() => undefined);
            }
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setEnded(true);
          }}
          onVolumeChange={sound.onVolumeChange}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setLength(Number.isFinite(el.duration) ? el.duration : 0);
            if (!begun.current) {
              // The person opened this video on purpose, so it starts now (with sound only if they turned sound on).
              begun.current = true;
              el.muted = !useVideoPrefs.getState().soundOn;
              startPlayback(el, () => undefined);
            }
          }}
          onError={() => toast.error(t('post.player.cantPlay'))}
        />
      )}

      <header className="relative z-10 flex h-14 flex-none items-center bg-gradient-to-b from-night/70 to-transparent px-2 pt-1">
        <BackButton tone="glass" />
        <h1 className="m-0 flex-1 text-center text-[16px] font-extrabold">{t('post.player.title')}</h1>
        <button
          type="button"
          aria-label={sound.muted ? t('post.player.unmute') : t('post.player.mute')}
          onClick={sound.toggle}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-night/55 text-white"
        >
          {sound.muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </button>
        <button
          type="button"
          aria-label={t('post.options')}
          aria-haspopup="dialog"
          onClick={() => setMenu(true)}
          className="ml-1 flex h-11 w-11 flex-none items-center justify-center rounded-full bg-night/55 text-white"
        >
          <EllipsisVertical size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 items-end justify-end px-3 pb-8">
        <button type="button" onClick={toggle} aria-label={ended ? t('post.player.replay') : playing ? t('post.player.pause') : t('post.player.play')} className="absolute inset-0 flex items-center justify-center">
          {ended ? (
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-night/60 text-white">
              <RotateCcw size={28} aria-hidden="true" />
            </span>
          ) : (
            !playing && (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-night/55 text-white">
                <Play size={22} className="ml-0.5 fill-white" aria-hidden="true" />
              </span>
            )
          )}
        </button>

        <div className="relative flex flex-col items-center gap-4">
          <Action label={compactNumber(p.likeCount)} name={p.viewer.liked ? t('post.unlike') : t('post.like')} pressed={p.viewer.liked} onClick={() => like.mutate({ id: p.id, liked: p.viewer.liked })}>
            <Heart size={26} className={cn(p.viewer.liked ? 'fill-heart text-heart' : 'text-white')} aria-hidden="true" />
          </Action>
          <Action label={compactNumber(p.replyCount)} name={t('post.player.comments')} onClick={() => setComments(true)}>
            <MessageSquare size={26} aria-hidden="true" />
          </Action>
          <Action label={t('post.player.send')} name={t('post.player.send')} onClick={() => setShare(true)}>
            <Send size={26} aria-hidden="true" />
          </Action>
          <Action label={p.viewer.saved ? t('post.player.saved') : t('post.player.save')} name={p.viewer.saved ? t('post.player.saved') : t('post.player.save')} pressed={p.viewer.saved} onClick={() => save.mutate({ id: p.id, saved: p.viewer.saved })}>
            <Bookmark size={26} className={cn(p.viewer.saved && 'fill-white')} aria-hidden="true" />
          </Action>
        </div>
      </div>

      <section className="relative z-10 flex-none bg-gradient-to-t from-night via-night/90 to-transparent px-4 pb-4 pt-8">
        <ProgressLine
          current={now}
          duration={length || media.durationSec || 0}
          label={t('post.player.seek')}
          className="bottom-full"
          onSeek={seek}
          onScrubStart={() => {
            resume.current = !!video.current && !video.current.paused && !video.current.ended;
            video.current?.pause();
          }}
          onScrubEnd={() => {
            if (resume.current) start();
          }}
        />
        <div className="flex items-center gap-2.5">
          <Link to={paths.profile(p.author.id, me.id)} aria-label={t('post.openProfile', { name: p.author.name })}>
            <Avatar user={p.author} size={42} />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-extrabold">{p.author.name}</div>
            <div className="truncate text-[12px] text-white/75">
              <Meta post={p} />
            </div>
          </div>
          {!mine && (
            <button
              type="button"
              aria-pressed={p.viewer.following}
              onClick={() => follow.mutate({ userId: p.author.id, following: p.viewer.following })}
              className={cn('h-10 rounded-full border-[1.5px] border-white px-4 text-[13px] font-bold', p.viewer.following ? 'bg-white text-brand' : 'bg-transparent text-white')}
            >
              {p.viewer.following ? t('post.player.following') : t('post.player.follow')}
            </button>
          )}
        </div>
        {p.text && <p className="m-0 mt-2.5 line-clamp-3 whitespace-pre-wrap break-words text-[14px] leading-5">{p.text}</p>}

        <form onSubmit={sendComment} className="mt-3 flex items-center gap-2">
          <label htmlFor="video-comment" className="sr-only-label">
            {t('post.player.commentLabel')}
          </label>
          <input
            id="video-comment"
            value={draft}
            maxLength={1000}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('post.player.commentPlaceholder')}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-full bg-white/15 px-4 text-[14px] text-white outline-none placeholder:text-white/70"
          />
          <Button type="submit" variant="light" className="rounded-full px-5" disabled={!draft.trim()} loading={reply.isPending}>
            {t('post.player.post')}
          </Button>
        </form>
      </section>

      <PostMenu post={p} mine={mine} open={menu} onClose={() => setMenu(false)} onReport={() => navigate(paths.report('post', p.id))} onDeleted={() => navigate(paths.home, { replace: true })} />
      <SharePostSheet post={share ? p : null} onClose={() => setShare(false)} />
      <CommentsSheet post={comments ? p : null} onClose={() => setComments(false)} />
    </Screen>
  );
}

/** A tiny component so the hook runs only after the post has loaded. */
function Meta({ post }: { post: Post }) {
  return <>{usePostMeta(post)}</>;
}

function Action({ children, label, name, pressed, onClick }: { children: ReactNode; label: string; name: string; pressed?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={name} aria-pressed={pressed} onClick={onClick} className="flex min-h-[60px] w-14 flex-col items-center gap-1 text-[12px] font-bold text-white">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-night/55">{children}</span>
      {label}
    </button>
  );
}
