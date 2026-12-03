import type { Message } from '@banglarmokh/contracts';
import { Pause, Play } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { mediaSrc } from '@/lib/api/http';
import { systemText } from '@/lib/chat-text';
import { cn } from '@/lib/cn';
import { clock, clockTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { firstName, toneTextClass } from '@/lib/people';

interface MessageBubbleProps {
  message: Message;
  meId: string;
  /** Is this a group chat? Group chats show who wrote each message. */
  group: boolean;
  /** First message of a run by the same person: show the name above it. */
  showSender: boolean;
  /** Last message of a run by the same person: show the picture beside it. */
  showAvatar?: boolean;
  /** Names of admins, to write "Farhana · Admin" like the design. */
  adminIds?: ReadonlySet<string>;
}

/** The design's two bubble shapes: the corner next to the sender is square (rounded-tr-none / rounded-tl-none). */
const SHAPE_MINE = 'rounded-2xl rounded-tr-none';
const SHAPE_THEIRS = 'rounded-2xl rounded-tl-none';
/** Colours of a bubble: white with a thin border for the other person, green for me. */
const LOOK_MINE = 'bg-ptGreen-600 text-white shadow-xs';
const LOOK_THEIRS = 'border border-slate-200 bg-white text-slate-800 shadow-xs';

/** One line in the conversation: text, photo, video, voice message, shared post, or a group event. */
export function MessageBubble({ message, meId, group, showSender, showAvatar = showSender, adminIds }: MessageBubbleProps) {
  const { t, i18n } = useTranslation();
  const mine = message.sender.id === meId;

  if (message.type === 'system') {
    const text = systemText(t, message.text, message.sender.name, mine);
    if (!text) return null;
    return <div className="my-0.5 max-w-[300px] self-center rounded-full bg-slate-200 px-3 py-1 text-center text-[11px] font-semibold leading-snug text-slate-600">{text}</div>;
  }

  const status = mine ? (message.seenBy > 0 ? (group ? t('chats.chat.seenBy', { count: message.seenBy }) : t('chats.chat.seen')) : t('chats.chat.sent')) : null;
  const time = clockTime(message.createdAt, i18n.language);
  const meta = status ? `${time} · ${status}` : time;
  const shape = mine ? SHAPE_MINE : SHAPE_THEIRS;

  return (
    <div className={cn('flex w-full items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
      {group && !mine && <div className="mb-[18px] w-[30px] flex-none">{showAvatar && <Avatar user={message.sender} size={30} />}</div>}
      <div className={cn('flex min-w-0 max-w-[82%] flex-col gap-[3px]', mine ? 'items-end' : 'items-start')}>
        {group && !mine && showSender && (
          <span className={cn('px-1.5 text-[11px] font-extrabold', toneTextClass(message.sender.id))}>
            {firstName(message.sender.name)}
            {adminIds?.has(message.sender.id) ? ` · ${t('chats.chat.adminTag')}` : ''}
          </span>
        )}
        <Body message={message} mine={mine} group={group} shape={shape} meta={meta} />
        {/* A text bubble carries its time inside, like the design. Pictures, videos and voice messages show it underneath. */}
        {message.type !== 'text' && <span className="px-1 text-[10px] font-semibold text-slate-500">{meta}</span>}
      </div>
    </div>
  );
}

interface BodyProps {
  message: Message;
  mine: boolean;
  group: boolean;
  shape: string;
  /** "10:15 AM · Seen". */
  meta: string;
}

function Body({ message, mine, group, shape, meta }: BodyProps) {
  const { t } = useTranslation();
  const src = mediaSrc(message.mediaUrl);

  switch (message.type) {
    case 'photo':
      return (
        <div className={cn('overflow-hidden border border-slate-200 bg-white text-slate-800 shadow-xs', shape, group ? 'w-[220px]' : 'w-[240px]')}>
          {src ? (
            <img src={src} alt={t('chats.chat.photoFrom', { name: message.sender.name })} loading="lazy" decoding="async" className="block max-h-[300px] min-h-[120px] w-full bg-slate-100 object-cover" />
          ) : (
            <div className="flex h-[120px] items-center justify-center bg-slate-100 px-3 text-center text-xs text-slate-600">{t('common.errors.not_available')}</div>
          )}
          {message.text && <p className="m-0 whitespace-pre-wrap break-words px-3 pb-2.5 pt-2 text-xs leading-relaxed">{message.text}</p>}
        </div>
      );
    case 'video':
      return <VideoCard message={message} src={src} group={group} />;
    case 'voice':
      return <VoiceBubble id={message.id} url={message.mediaUrl} seconds={message.durationSec ?? 0} mine={mine} shape={shape} />;
    case 'post':
      return <SharedPost message={message} />;
    default:
      return (
        <div className={cn('min-w-0 max-w-full p-3', shape, mine ? LOOK_MINE : LOOK_THEIRS)}>
          <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed">{message.text}</p>
          <span className={cn('mt-1 block text-[10px]', mine ? 'text-right text-emerald-100' : 'text-slate-500')}>{meta}</span>
        </div>
      );
  }
}

/** A video looks like a picture with a play button (as in the design); one tap starts it inside the chat. */
function VideoCard({ message, src, group }: { message: Message; src: string | null; group: boolean }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const length = message.durationSec ?? 0;

  if (!src) return <p className="m-0 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">{t('common.errors.not_available')}</p>;

  const start = () => {
    setStarted(true);
    video.current?.play().catch(() => setStarted(false));
  };

  return (
    <div className={cn('relative h-[260px] overflow-hidden rounded-2xl bg-slate-900 shadow-xs', group ? 'w-[220px]' : 'w-[200px]')}>
      <video
        ref={video}
        src={`${src}#t=0.1`}
        preload="metadata"
        playsInline
        controls={started}
        aria-label={t('chats.chat.videoFrom', { name: message.sender.name })}
        className="block h-full w-full object-cover"
      />
      {!started && (
        <button
          type="button"
          onClick={start}
          aria-label={length > 0 ? t('chats.chat.playVideoTime', { time: clock(length) }) : t('chats.chat.playVideo')}
          className="on-dark absolute inset-0 flex items-center justify-center"
        >
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90">
            <Play size={22} className="ml-0.5 fill-brand text-brand" />
          </span>
          {length > 0 && (
            <span aria-hidden="true" className="absolute bottom-2.5 left-2.5 flex h-6 items-center rounded-lg bg-black/60 px-2 text-[11px] font-bold text-white">
              {clock(length)}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

function SharedPost({ message }: { message: Message }) {
  const { t } = useTranslation();
  const post = message.post;
  if (!post) return <p className="m-0 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">{t('common.errors.not_available')}</p>;
  return (
    <Link to={paths.post(post.id)} className="box-border flex w-[250px] max-w-full flex-col gap-2 rounded-2xl border border-emerald-200 bg-white p-3 text-slate-800 shadow-xs">
      <span className="text-[10px] font-extrabold tracking-wide text-ptGreen-700">
        {post.groupName ? t('chats.chat.sharedPostIn', { group: post.groupName.toLocaleUpperCase() }) : t('chats.chat.sharedPost')}
      </span>
      <span className="line-clamp-3 break-words text-xs leading-relaxed">{post.text}</span>
      <span className="text-[11px] font-bold text-slate-600">{t('chats.chat.postLine', { author: post.authorName, answers: t('common.count.answers', { count: post.replyCount }) })}</span>
    </Link>
  );
}

/** Only one voice message plays at a time. */
let nowPlaying: HTMLAudioElement | null = null;

/** A small wave drawing that looks the same every time for the same message. */
function waveform(seed: string, bars = 22): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return Array.from({ length: bars }, () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    return 8 + (h % 19);
  });
}

function VoiceBubble({ id, url, seconds, mine, shape }: { id: string; url: string | null; seconds: number; mine: boolean; shape: string }) {
  const { t } = useTranslation();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const src = mediaSrc(url);
  const bars = useMemo(() => waveform(id), [id]);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      if (nowPlaying && nowPlaying !== el) nowPlaying.pause();
      nowPlaying = el;
      el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
    }
  };

  return (
    <div
      className={cn('flex w-[236px] max-w-full items-center gap-2.5 p-2.5', shape, mine ? LOOK_MINE : LOOK_THEIRS)}
      role="group"
      aria-label={t('chats.chat.voiceLength', { time: clock(seconds) })}
    >
      <button
        type="button"
        disabled={!src}
        onClick={toggle}
        aria-label={playing ? t('chats.chat.pauseVoice') : t('chats.chat.playVoice')}
        className={cn('flex h-8 w-8 flex-none items-center justify-center rounded-full', mine ? 'on-dark bg-white/20 text-white' : 'bg-ptGreen-600 text-white')}
      >
        {playing ? <Pause size={14} className="fill-current" aria-hidden="true" /> : <Play size={14} className="ml-0.5 fill-current" aria-hidden="true" />}
      </button>
      <div className="flex h-7 flex-1 items-center gap-0.5" aria-hidden="true">
        {bars.map((h, i) => (
          <span
            key={i}
            style={{ height: h }}
            className={cn('min-w-0 flex-1 rounded-full', i / bars.length < progress ? (mine ? 'bg-white' : 'bg-ptGreen-600') : mine ? 'bg-white/45' : 'bg-slate-300')}
          />
        ))}
      </div>
      <span className={cn('flex-none text-[10px] font-bold tabular-nums', mine ? 'text-white' : 'text-slate-500')}>{clock(seconds)}</span>
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          onTimeUpdate={(e) => {
            const d = e.currentTarget.duration;
            setProgress(Number.isFinite(d) && d > 0 ? e.currentTarget.currentTime / d : 0);
          }}
        />
      )}
    </div>
  );
}
