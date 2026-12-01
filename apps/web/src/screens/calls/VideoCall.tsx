import type { UserProfile } from '@banglarmokh/contracts';
import { Mic, MicOff, RefreshCw, UserPlus, Video, VideoOff, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { mediaSrc } from '@/lib/api/http';
import { cn } from '@/lib/cn';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { BackCircle, CircleButton, EndButton, PreviewNote, useStopwatch, WithPeer } from './parts';

/** Screen 24: a video call. Full-screen picture of the other person, a small picture of you, and the buttons. */
export function VideoCall() {
  const { userId } = useParams();
  return <WithPeer userId={userId} look="night">{(peer) => <VideoView peer={peer} />}</WithPeer>;
}

function VideoView({ peer }: { peer: UserProfile }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const time = useStopwatch();
  const end = useGoBack(paths.chats);
  const [cam, setCam] = useState(true);
  const [mic, setMic] = useState(true);
  const [speaker, setSpeaker] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const myPhoto = mediaSrc(me?.avatarUrl);

  return (
    <Screen tone="none" className="on-dark overflow-hidden bg-night text-white">
      {/*
        The other person's video would be here. There is no video connection yet, so the screen shows the person's
        picture and the "Preview only" note instead of a made-up camera image.
      */}
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_42%,#22323c_0%,#0b141a_72%)] px-8 pb-24">
        {/* On short phones the picture shrinks so it does not slide under the small picture of you. */}
        <span className="inline-flex rounded-full border-4 border-white/20 [@media(max-height:700px)]:[zoom:0.75]">
          <Avatar user={peer} size={144} />
        </span>
        <PreviewNote className="mt-8 max-w-[300px]" />
      </div>

      <div className="absolute left-3 right-3 top-4 flex items-center gap-2">
        <BackCircle label={t('calls.backToChat')} fallback={paths.chats} className="bg-night/60" />
        <div className="flex h-11 min-w-0 flex-col justify-center rounded-[22px] bg-night/60 px-3.5">
          <h1 className="m-0 truncate text-[15px] font-extrabold leading-[19px]">{peer.name}</h1>
          <p className="m-0 text-[12px] font-bold leading-4 text-[#bfe3d3]">{t('calls.timerStatus', { time })}</p>
        </div>
        <Link to={paths.newGroup} aria-label={t('calls.addPeopleLabel')} className="ml-auto flex h-11 w-11 flex-none items-center justify-center rounded-full bg-night/60">
          <UserPlus size={20} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      </div>

      {/* You: a small picture on the right. */}
      <div role="group" aria-label={t('calls.you')} className="absolute right-3.5 top-[78px] flex h-[150px] w-[110px] flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[18px] border-2 border-white/85 bg-night-2">
        {cam && myPhoto ? (
          <img src={myPhoto} alt="" className={cn('h-full w-full object-cover', flipped && '-scale-x-100')} />
        ) : (
          <>
            {me && <Avatar user={me} size={48} />}
            {!cam && <span className="text-[11px] font-bold text-[#c9d3ce]">{t('calls.cameraOffNote')}</span>}
          </>
        )}
      </div>

      {!mic && (
        <div role="status" className="absolute bottom-[150px] left-1/2 flex h-9 -translate-x-1/2 items-center whitespace-nowrap rounded-[18px] bg-night/75 px-3.5 text-[13px] font-bold">
          {t('calls.youMuted')}
        </div>
      )}

      <div role="group" aria-label={t('calls.controls')} className="absolute inset-x-3 bottom-[22px] flex items-center justify-between rounded-[28px] bg-night/80 px-2.5 py-3.5">
        {/* Only your own picture can be mirrored, so without a picture this button is switched off. */}
        <CircleButton label={t('calls.switchCamera')} disabled={!cam || !myPhoto} onClick={() => setFlipped(!flipped)}>
          <RefreshCw size={22} strokeWidth={2.1} aria-hidden="true" />
        </CircleButton>
        <CircleButton label={cam ? t('calls.cameraOff') : t('calls.cameraOn')} on={!cam} onClick={() => setCam(!cam)}>
          {cam ? <Video size={23} strokeWidth={2.1} aria-hidden="true" /> : <VideoOff size={23} strokeWidth={2.1} aria-hidden="true" />}
        </CircleButton>
        <CircleButton label={mic ? t('calls.micOff') : t('calls.micOn')} on={!mic} onClick={() => setMic(!mic)}>
          {mic ? <Mic size={22} strokeWidth={2.1} aria-hidden="true" /> : <MicOff size={22} strokeWidth={2.1} aria-hidden="true" />}
        </CircleButton>
        <CircleButton label={t('calls.speaker')} on={speaker} pressed={speaker} onClick={() => setSpeaker(!speaker)}>
          <Volume2 size={22} strokeWidth={2.1} aria-hidden="true" />
        </CircleButton>
        <EndButton label={t('calls.endCall')} onClick={end} />
      </div>
    </Screen>
  );
}
