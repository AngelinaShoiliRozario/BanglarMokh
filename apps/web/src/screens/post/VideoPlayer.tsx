import type { Post } from '@banglarmokh/contracts';
import { Bookmark, Heart, MessageSquare, Pause, Play, Send, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { SharePostSheet } from '@/components/post/SharePostSheet';
import { usePostMeta } from '@/components/post/parts';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { postsApi } from '@/lib/api/endpoints';
import { mediaSrc } from '@/lib/api/http';
import { useCreateReply, usePost, useReplies, useToggleFollow, useToggleLike, useToggleSave } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock, compactNumber, relativeTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

/** Screen 9: full-screen video with Like, Comments, Send, Save, Follow and a comment box. */
export function VideoPlayer() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const me = useSession((s) => s.me);
  const post = usePost(id);
  const like = useToggleLike();
  const save = useToggleSave();
  const follow = useToggleFollow();
  const reply = useCreateReply(id ?? '');
  const video = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [now, setNow] = useState(0);
  const [length, setLength] = useState(0);
  const [share, setShare] = useState(false);
  const [comments, setComments] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (video.current) video.current.muted = muted;
  }, [muted]);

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
  if (post.isError || !me || !p || p.media?.type !== 'video') {
    return (
      <Screen className="bg-white">
        <div className="p-2">
          <BackButton tone="tile" />
        </div>
        {post.isError ? <ErrorState error={post.error} onRetry={() => void post.refetch()} /> : <EmptyState body={t('post.player.notVideo')} />}
      </Screen>
    );
  }

  const src = mediaSrc(p.media.url);
  const total = length || p.media.durationSec || 0;
  const mine = p.author.id === me.id;

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => toast.error(t('post.player.cantPlay')));
      if (!counted.current) {
        counted.current = true;
        postsApi.view(p.id).catch(() => undefined);
      }
    } else {
      el.pause();
    }
  };

  const seek = (value: number) => {
    if (video.current) video.current.currentTime = value;
    setNow(value);
  };

  const sendComment = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || reply.isPending) return;
    reply.mutate(text, {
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
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onError={() => toast.error(t('post.player.cantPlay'))}
        />
      )}

      <header className="relative z-10 flex h-14 flex-none items-center bg-gradient-to-b from-night/70 to-transparent px-2 pt-1">
        <BackButton tone="glass" />
        <h1 className="m-0 flex-1 text-center text-[16px] font-extrabold">{t('post.player.title')}</h1>
        <button
          type="button"
          aria-label={muted ? t('post.player.unmute') : t('post.player.mute')}
          aria-pressed={muted}
          onClick={() => setMuted((m) => !m)}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-night/55 text-white"
        >
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </button>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 items-end justify-end px-3 pb-3">
        <button type="button" onClick={toggle} aria-label={playing ? t('post.player.pause') : t('post.player.play')} className="absolute inset-0 flex items-center justify-center">
          {!playing && (
            <span className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-white/90 text-brand">
              <Play size={34} className="ml-1 fill-brand" aria-hidden="true" />
            </span>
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
        <p className="m-0 mt-2.5 line-clamp-3 whitespace-pre-wrap break-words text-[14px] leading-5">{p.text}</p>

        <div className="mt-3 flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? t('post.player.pause') : t('post.player.play')}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white/15"
          >
            {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} className="ml-0.5" aria-hidden="true" />}
          </button>
          <span className="w-10 flex-none text-[12px] font-semibold tabular-nums">{clock(now)}</span>
          <input
            type="range"
            min={0}
            max={total || 1}
            step={0.1}
            value={Math.min(now, total || 1)}
            disabled={total === 0}
            aria-label={t('post.player.seek')}
            aria-valuetext={`${clock(now)} / ${clock(total)}`}
            onChange={(e) => seek(Number(e.target.value))}
            className="h-11 min-w-0 flex-1 accent-white"
          />
          <span className="w-10 flex-none text-right text-[12px] font-semibold tabular-nums">{clock(total)}</span>
        </div>

        <form onSubmit={sendComment} className="mt-2 flex items-center gap-2">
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

      <SharePostSheet postId={share ? p.id : null} onClose={() => setShare(false)} />
      <CommentsSheet postId={p.id} open={comments} onClose={() => setComments(false)} lang={i18n.language} />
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

function CommentsSheet({ postId, open, onClose, lang }: { postId: string; open: boolean; onClose: () => void; lang: string }) {
  const { t } = useTranslation();
  const replies = useReplies(open ? postId : undefined);
  return (
    <Sheet open={open} onClose={onClose} title={t('post.player.comments')}>
      <h2 className="m-0 mb-3 text-[18px] font-extrabold text-ink" aria-hidden="true">
        {t('post.player.comments')}
      </h2>
      <div className="max-h-[50dvh] overflow-y-auto text-ink">
        {replies.isPending && <Loading />}
        {replies.isError && <ErrorState error={replies.error} onRetry={() => void replies.refetch()} />}
        {replies.isSuccess && replies.data.items.length === 0 && <p className="m-0 py-6 text-center text-[14px] text-muted">{t('post.detail.none')}</p>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {(replies.data?.items ?? []).map((r) => (
            <li key={r.id} className="flex gap-2.5">
              <Avatar user={r.author} size={34} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-bold">
                  {r.author.name} <span className="font-medium text-muted-2">· {relativeTime(r.createdAt, t, lang)}</span>
                </div>
                <p className="m-0 whitespace-pre-wrap break-words text-[14px] leading-5">{r.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
