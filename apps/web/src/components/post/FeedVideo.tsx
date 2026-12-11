import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Fa } from '@/components/ui/Fa';
import { clock } from '@/lib/format';
import { videoRatio } from '@/lib/media';
import { paths } from '@/lib/paths';
import { ProgressHairline } from './ProgressLine';
import { useAutoPlay } from './useAutoPlay';

export interface FeedVideoView {
  src: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

/**
 * The video of a post in the feed (Change 3). A tall box (a 9:16 phone video gets a 4:5 box), the first picture at once, and it plays by
 * itself without sound when 60% of it is on screen (see useAutoPlay). One tap on the sound button turns sound on for the next videos too.
 * A tap on the video opens the full-screen player. A Play button shows when the video is not playing, and "Play again" when it ended.
 * `preview` is the preview of a new post: a picture with a Play sign, nothing moves.
 */
export function FeedVideo({ postId, video, preview = false }: { postId: string; video: FeedVideoView; preview?: boolean }) {
  const { t } = useTranslation();
  const auto = useAutoPlay({ id: postId, enabled: !preview });
  /** An old video has no size in our records. The phone reads it once from the video and uses it only to draw the box. */
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const [time, setTime] = useState({ now: 0, length: 0 });
  const size = video.width && video.height ? video : measured;
  const length = time.length || video.durationSec || 0;

  return (
    <div ref={auto.boxRef} className="relative block overflow-hidden bg-night-3" style={{ aspectRatio: String(videoRatio(size)) }}>
      {auto.near && (
        <video
          ref={auto.videoRef}
          src={`${video.src}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          tabIndex={-1}
          aria-hidden="true"
          className="absolute inset-0 block h-full w-full object-cover"
          {...auto.events}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setTime((s) => ({ ...s, length: Number.isFinite(el.duration) ? el.duration : 0 }));
            if (!(video.width && video.height) && el.videoWidth > 0 && el.videoHeight > 0) setMeasured({ width: el.videoWidth, height: el.videoHeight });
          }}
          onTimeUpdate={(e) => {
            const now = e.currentTarget.currentTime; // read it here: inside the updater below the event is already over
            setTime((s) => ({ ...s, now }));
          }}
        />
      )}
      <Link to={paths.video(postId)} aria-label={t('post.video', { time: clock(video.durationSec ?? 0) })} className="absolute inset-0" />

      {preview ? (
        <span aria-hidden="true" className="absolute left-1/2 top-1/2 -ml-8 -mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-ptGreen-600">
          <Fa name="play" className="text-[26px]" />
        </span>
      ) : (
        !auto.playing && (
          <button
            type="button"
            onClick={auto.play}
            aria-label={auto.ended ? t('post.player.replay') : t('post.player.play')}
            className="absolute left-1/2 top-1/2 -ml-8 -mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-ptGreen-600"
          >
            {auto.ended ? <RotateCcw size={26} aria-hidden="true" /> : <Fa name="play" className="text-[26px]" />}
          </button>
        )
      )}

      {video.durationSec != null && (
        <span className="pointer-events-none absolute bottom-3 left-3 flex h-[26px] items-center rounded-[13px] bg-black/60 px-2.5 text-xs font-bold text-white">{clock(video.durationSec)}</span>
      )}

      {!preview && (
        <>
          <button
            type="button"
            onClick={auto.sound.toggle}
            aria-label={auto.sound.muted ? t('post.player.unmute') : t('post.player.mute')}
            className="absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60">
              {auto.sound.muted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
            </span>
          </button>
          {(auto.playing || time.now > 0) && <ProgressHairline current={time.now} duration={length} />}
        </>
      )}
    </div>
  );
}
