import type { ChatDetail } from '@banglarmokh/contracts';
import { MessageCircle, Mic, MicOff, RefreshCw, UserPlus, Video, VideoOff } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Avatar, type AvatarUser } from '@/components/ui/Avatar';
import { Screen } from '@/components/layout/Screen';
import { useChat } from '@/lib/api/hooks/chats';
import { cn } from '@/lib/cn';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';
import { BackCircle, CallLoading, CallMessage, CircleButton, CircleLink, EndButton, ID_RE, PreviewNote, useStopwatch } from './parts';

/** The design shows six tiles (two columns, three rows). */
const MAX_TILES = 6;

/** Screen 25: a group call. A grid of people, and the buttons under it. */
export function GroupCall() {
  const { t } = useTranslation();
  const { chatId } = useParams();
  const valid = !!chatId && ID_RE.test(chatId);
  const chat = useChat(valid ? chatId : undefined);

  if (!valid) return <CallMessage look="night" text={t('calls.invalid')} />;
  if (chat.isPending) return <CallLoading look="night" />;
  if (chat.isError) return <CallMessage look="night" error={chat.error} onRetry={() => void chat.refetch()} />;
  // A one-to-one chat has no group call: its calls start from the person's own screen.
  if (chat.data.kind !== 'group') return <CallMessage look="night" text={t('calls.invalid')} />;
  return <Group chat={chat.data} />;
}

interface Tile {
  user: AvatarUser;
  isMe: boolean;
}

/** Up to five other members, and you in the third place (like the design). */
function pickTiles(chat: ChatDetail, me: AvatarUser | null): Tile[] {
  const others: Tile[] = chat.members
    .map((m) => m.user)
    .filter((u) => u.id !== me?.id)
    .slice(0, me ? MAX_TILES - 1 : MAX_TILES)
    .map((user) => ({ user, isMe: false }));
  if (me) others.splice(Math.min(2, others.length), 0, { user: me, isMe: true });
  return others;
}

function Group({ chat }: { chat: ChatDetail }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const time = useStopwatch();
  const leave = useGoBack(paths.chat(chat.id));
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [focus, setFocus] = useState<string | null>(null);

  const tiles = pickTiles(chat, me);
  const rows = Math.max(1, Math.ceil(tiles.length / 2));
  const idle = 'bg-white/[0.12]';

  return (
    <Screen tone="none" className="on-dark overflow-hidden bg-night text-white">
      <header className="flex h-[72px] flex-none items-center gap-2 px-3 pt-4">
        <BackCircle label={t('calls.backToGroup')} fallback={paths.chat(chat.id)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="m-0 truncate text-[16px] font-extrabold">{chat.title}</h1>
          <p className="m-0 text-[12px] font-bold text-[#bfe3d3]">{t('calls.groupSubtitle', { count: chat.memberCount, time })}</p>
        </div>
        <Link to={paths.newGroup} aria-label={t('calls.addPeopleLabel')} className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white/10">
          <UserPlus size={20} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      </header>

      <PreviewNote className="mx-3 mb-0.5 flex-none" />

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 p-2" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
        {tiles.map(({ user, isMe }, i) => {
          const focused = focus === user.id;
          const muted = isMe && !mic;
          const note = isMe ? (cam ? '' : t('calls.cameraOffNote')) : t('calls.notConnected');
          const label = [t('calls.tileLabel', { name: isMe ? t('calls.you') : user.name, note }).replace(/, $/, ''), muted ? t('calls.mutedLabel') : ''].filter(Boolean).join(', ');
          return (
            <button
              key={user.id}
              type="button"
              aria-pressed={focused}
              aria-label={label}
              onClick={() => setFocus(focused ? null : user.id)}
              className={cn(
                'relative min-h-0 overflow-hidden rounded-[20px] border-[3px] bg-night-2 p-0 text-white',
                focused ? 'border-online-soft' : 'border-transparent',
                // An odd person in the last row takes the full width.
                tiles.length > 1 && tiles.length % 2 === 1 && i === tiles.length - 1 && 'col-span-2',
              )}
            >
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                <span className={cn('inline-flex rounded-full border-[3px]', focused ? 'border-online-soft' : 'border-white/25')}>
                  <Avatar user={user} size={64} />
                </span>
                {note && <span className="text-[12px] font-bold text-[#c9d3ce]">{note}</span>}
              </span>
              <span className="absolute bottom-2 left-2 flex h-7 items-center gap-1.5 rounded-[14px] bg-night/70 px-2.5 text-[12px] font-extrabold">
                {muted && <MicOff size={13} strokeWidth={2.4} aria-hidden="true" className="text-accent" />}
                {isMe ? t('calls.you') : firstName(user.name)}
              </span>
            </button>
          );
        })}
      </div>

      <div role="group" aria-label={t('calls.controls')} className="mx-3 mb-[22px] mt-1.5 flex flex-none items-center justify-between rounded-[28px] bg-night-3 px-2.5 py-3">
        <CircleButton label={mic ? t('calls.micOff') : t('calls.micOn')} on={!mic} idle={idle} onClick={() => setMic(!mic)}>
          {mic ? <Mic size={22} strokeWidth={2.1} aria-hidden="true" /> : <MicOff size={22} strokeWidth={2.1} aria-hidden="true" />}
        </CircleButton>
        <CircleButton label={cam ? t('calls.cameraOff') : t('calls.cameraOn')} on={!cam} idle={idle} onClick={() => setCam(!cam)}>
          {cam ? <Video size={23} strokeWidth={2.1} aria-hidden="true" /> : <VideoOff size={23} strokeWidth={2.1} aria-hidden="true" />}
        </CircleButton>
        {/* There is no camera in the preview, so this button is switched off (it keeps the design's row of buttons). */}
        <CircleButton label={t('calls.switchCamera')} idle={idle} disabled>
          <RefreshCw size={22} strokeWidth={2.1} aria-hidden="true" />
        </CircleButton>
        <CircleLink label={t('calls.openGroupChat')} to={paths.chat(chat.id)} idle={idle}>
          <MessageCircle size={22} strokeWidth={2.1} aria-hidden="true" />
        </CircleLink>
        <EndButton label={t('calls.leaveCall')} onClick={leave} />
      </div>
    </Screen>
  );
}
