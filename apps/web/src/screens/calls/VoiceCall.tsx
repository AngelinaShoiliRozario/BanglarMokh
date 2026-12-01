import type { UserProfile } from '@banglarmokh/contracts';
import { MessageCircle, MicOff, UserPlus, Video, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { BackCircle, EndCallIcon, PreviewNote, RoundButton, RoundLink, useMessagePeer, useStopwatch, WithPeer } from './parts';

/** Screen 23: a voice call. Mute, speaker, switch to video, add people, end, or write a message. */
export function VoiceCall() {
  const { userId } = useParams();
  return <WithPeer userId={userId} look="green">{(peer) => <Voice peer={peer} />}</WithPeer>;
}

function Voice({ peer }: { peer: UserProfile }) {
  const { t } = useTranslation();
  const time = useStopwatch();
  const end = useGoBack(paths.chats);
  const message = useMessagePeer(peer.id);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);

  const status = t('calls.timerStatus', { time }) + (muted ? ` · ${t('calls.youMuted')}` : '');

  return (
    <Screen tone="dark" className="on-dark overflow-hidden bg-brand-deep text-white">
      <header className="relative flex flex-none items-center justify-between px-6 pt-6 [@media(max-height:700px)]:pt-4">
        <BackCircle label={t('calls.backToChat')} fallback={paths.chats} />
        <div className="text-[13px] font-bold text-[#bfe3d3]">{t('calls.voiceCallTitle', { app: brand.name })}</div>
        <div aria-hidden="true" className="w-11" />
      </header>

      {/* On short phones (700px high or less) the big parts shrink so the name and the note stay visible; the middle part can still scroll, so the buttons below never move out of reach. */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 pb-3">
        <div className="relative mt-[min(70px,8dvh)] flex h-[250px] w-[250px] flex-none items-center justify-center [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:[zoom:0.7]">
          <div aria-hidden="true" className={cn('absolute inset-0 rounded-full border-2', muted ? 'border-white/[0.08]' : 'border-[rgba(126,224,168,0.35)]')} />
          <div aria-hidden="true" className={cn('absolute inset-[26px] rounded-full border-2', muted ? 'border-white/[0.12]' : 'border-[rgba(126,224,168,0.6)]')} />
          <Avatar user={peer} size={150} />
        </div>

        <div className="mt-5 flex flex-col items-center gap-1.5 text-center [@media(max-height:700px)]:mt-3">
          <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.5px]">{peer.name}</h1>
          <p className="m-0 text-[17px] font-bold text-[#bfe3d3]">{status}</p>
        </div>

        <PreviewNote className="mt-4 max-w-[300px] [@media(max-height:700px)]:mt-3" />
      </div>

      <div className="relative grid flex-none grid-cols-3 gap-x-2.5 gap-y-[18px] px-6 pb-11 pt-3 [@media(max-height:700px)]:pb-6">
        <RoundButton
          size={64}
          tone={muted ? 'light' : 'glass'}
          label={muted ? t('calls.unmute') : t('calls.mute')}
          icon={<MicOff size={24} strokeWidth={2.1} aria-hidden="true" />}
          onClick={() => setMuted(!muted)}
        />
        <RoundButton size={64} tone={speaker ? 'light' : 'glass'} label={t('calls.speaker')} pressed={speaker} icon={<Volume2 size={24} strokeWidth={2.1} aria-hidden="true" />} onClick={() => setSpeaker(!speaker)} />
        <RoundLink size={64} tone="glass" to={paths.call.video(peer.id)} replace label={t('calls.video')} icon={<Video size={25} strokeWidth={2.1} aria-hidden="true" />} />
        <RoundLink size={64} tone="glass" to={paths.newGroup} label={t('calls.addPeople')} icon={<UserPlus size={24} strokeWidth={2.1} aria-hidden="true" />} />
        <RoundButton size={64} tone="danger" label={t('calls.end')} icon={<EndCallIcon size={28} />} onClick={end} />
        <RoundButton size={64} tone="glass" label={t('calls.message')} disabled={message.busy} icon={<MessageCircle size={24} strokeWidth={2.1} aria-hidden="true" />} onClick={message.open} />
      </div>
    </Screen>
  );
}
