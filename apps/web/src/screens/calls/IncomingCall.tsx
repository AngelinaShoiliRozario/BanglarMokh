import type { UserProfile } from '@banglarmokh/contracts';
import { Phone, Video } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { toast } from '@/components/ui/Toast';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { EndCallIcon, PreviewNote, RoundLink, WithPeer } from './parts';

/** Screen 22: someone is calling you. Decline, answer with voice only, or accept the video call. */
export function IncomingCall() {
  const { userId } = useParams();
  return <WithPeer userId={userId} look="green">{(peer) => <Incoming peer={peer} />}</WithPeer>;
}

/** Faint diamond lattice behind the picture (only on this screen, like the Welcome screen). */
function Diamonds() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full contrast-more:hidden forced-colors:hidden">
      <defs>
        <pattern id={`${id}-tile`} width="52" height="52" patternUnits="userSpaceOnUse">
          <path d="M26 5 L47 26 L26 47 L5 26 Z" fill="none" stroke="#FFFFFF" strokeOpacity="0.05" strokeWidth="1.5" />
          <circle cx="26" cy="26" r="7" fill="none" stroke="#FFFFFF" strokeOpacity="0.05" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}-tile)`} />
    </svg>
  );
}

function Incoming({ peer }: { peer: UserProfile }) {
  const { t } = useTranslation();
  const city = cityLabel(t, peer.city);
  const line = [peer.relation === 'friends' ? t('calls.friend') : '', city].filter(Boolean).join(' · ');

  return (
    <Screen tone="dark" className="on-dark overflow-hidden bg-brand-deep text-white">
      <Diamonds />

      {/*
        Top part. On short phones (700px high or less) the big parts shrink so the name and the "Preview only" note stay
        visible; the part can still scroll on even shorter screens, so the answer buttons below never move out of reach.
      */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 pt-10 [@media(max-height:700px)]:pt-5">
        <div className="flex h-9 flex-none items-center gap-2 rounded-[18px] bg-white/10 px-3.5 text-[13px] font-bold">
          <Video size={18} strokeWidth={2.2} aria-hidden="true" className="text-online-soft" />
          {t('calls.videoCallTitle', { app: brand.name })}
        </div>

        <div className="relative mt-[min(84px,10dvh)] flex h-[240px] w-[240px] flex-none items-center justify-center [@media(max-height:700px)]:mt-3 [@media(max-height:700px)]:[zoom:0.75]">
          <div aria-hidden="true" className="absolute inset-0 rounded-[120px] bg-white/5" />
          <div aria-hidden="true" className="absolute inset-7 rounded-[92px] bg-white/[0.08]" />
          <span className="relative inline-flex rounded-full border-4 border-white/85">
            <Avatar user={peer} size={136} />
          </span>
        </div>

        <div className="mt-[22px] flex flex-col items-center gap-1.5 text-center [@media(max-height:700px)]:mt-3">
          <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.5px]">{peer.name}</h1>
          <p className="m-0 text-[16px] font-semibold text-[#bfe3d3]">{t('calls.incomingVideo')}</p>
          {line && <p className="m-0 text-[13px] text-[#9cc7b5]">{line}</p>}
        </div>

        <PreviewNote className="mb-3 mt-5 max-w-[300px] [@media(max-height:700px)]:mt-3" />
      </div>

      <div className="relative flex flex-none flex-col items-center gap-[26px] px-6 pb-11 pt-3 [@media(max-height:700px)]:gap-4 [@media(max-height:700px)]:pb-6">
        <div role="group" aria-label={t('calls.quickLabel')} className="flex flex-wrap justify-center gap-2">
          {(['busy', 'later'] as const).map((key) => (
            <button
              key={key}
              type="button"
              // Nothing is sent: this is a preview (the toast says so).
              onClick={() => toast.show(t('calls.previewShort'))}
              className="h-10 rounded-[20px] border border-white/30 bg-white/[0.08] px-3.5 text-[13px] font-bold text-white"
            >
              {t(`calls.quick.${key}`)}
            </button>
          ))}
        </div>

        <div className="flex w-full justify-between px-1.5">
          <RoundLink size={72} tone="danger" to={paths.chats} replace label={t('calls.decline')} icon={<EndCallIcon size={30} />} />
          <RoundLink size={72} tone="glass-strong" to={paths.call.voice(peer.id)} replace label={t('calls.voiceOnly')} icon={<Phone size={28} strokeWidth={2.2} aria-hidden="true" />} />
          <RoundLink size={72} tone="go" to={paths.call.video(peer.id)} replace label={t('calls.accept')} icon={<Video size={30} strokeWidth={2.2} aria-hidden="true" />} />
        </div>
      </div>
    </Screen>
  );
}
