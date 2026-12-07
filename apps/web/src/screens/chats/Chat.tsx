import type { ChatDetail, Message } from '@banglarmokh/contracts';
import { Fragment, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Composer } from '@/components/chat/Composer';
import { MarketBanner, CvChip } from '@/components/chat/MarketTools';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { BackButton, IconLink } from '@/components/ui/IconButton';
import { ErrorState, Loading } from '@/components/ui/States';
import { flatMessages, useChat, useChatMessages, useMarkRead } from '@/lib/api/hooks/chats';
import { cn } from '@/lib/cn';
import { dayLabel, sameDay } from '@/lib/format';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';

/** Screens 13 and 14: a one-to-one chat or a group chat (the same screen, a few details differ). */
export function Chat() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const me = useSession((s) => s.me);
  const chat = useChat(id);
  const history = useChatMessages(id);
  const messages = useMemo(() => flatMessages(history.data), [history.data]);
  useMarkRead(id, messages.at(-1), me?.id);

  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const heightBefore = useRef<number | null>(null);

  // Keep the newest message in view, but never pull the screen down while someone reads older messages.
  const lastMine = messages.at(-1)?.sender.id === me?.id;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (heightBefore.current !== null) {
      el.scrollTop += el.scrollHeight - heightBefore.current;
      heightBefore.current = null;
    } else if (stick.current || lastMine) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, lastMine, chat.isSuccess]);

  const onScroll = () => {
    const el = box.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  // A photo that finishes loading makes the list taller: stay at the bottom if we were there.
  const keepBottom = () => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  };

  const loadOlder = () => {
    if (box.current) heightBefore.current = box.current.scrollHeight;
    void history.fetchNextPage();
  };

  if (!me) return null;

  if (chat.isError || history.isError) {
    return (
      <Screen className="bg-chat">
        <PlainBar />
        <ErrorState error={chat.error ?? history.error} onRetry={() => void Promise.all([chat.refetch(), history.refetch()])} />
      </Screen>
    );
  }
  if (!chat.data || history.isPending) {
    return (
      <Screen className="bg-chat">
        <PlainBar />
        <Loading />
      </Screen>
    );
  }

  const c = chat.data;
  const group = c.kind === 'group';
  const adminIds = new Set(c.members.filter((m) => m.role === 'admin').map((m) => m.user.id));
  const market = c.context === 'marketplace';

  return (
    <Screen className="bg-chat">
      <Header chat={c} meId={me.id} />
      {market && <MarketBanner chatId={c.id} />}
      {group && <CallStrip chatId={c.id} />}

      <div
        ref={box}
        onScroll={onScroll}
        onLoadCapture={keepBottom}
        role="log"
        aria-label={t('chats.chat.messagesLabel')}
        aria-live="polite"
        aria-relevant="additions"
        className={cn('no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-2.5 pt-3 text-xs', group ? 'gap-2.5' : 'gap-2')}
      >
        {/* A short chat sits at the bottom, next to the message box, like the design. A long chat fills the space and scrolls. */}
        {messages.length > 0 && <div aria-hidden="true" className="min-h-0 flex-1" />}
        {history.hasNextPage && (
          <div className="flex justify-center pb-1">
            <Button variant="soft" size="chip" className="h-9 bg-white" loading={history.isFetchingNextPage} onClick={loadOlder}>
              {t('chats.chat.older')}
            </Button>
          </div>
        )}
        {messages.length === 0 && <p className="m-auto max-w-[260px] text-center text-sm leading-[21px] text-muted">{t('chats.chat.empty')}</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          return (
            <Fragment key={m.id}>
              {newDay && <div className="flex h-[26px] flex-none items-center self-center rounded-[13px] bg-day px-3 text-xs font-bold text-muted">{dayLabel(m.createdAt, t, i18n.language)}</div>}
              <MessageBubble message={m} meId={me.id} group={group} showSender={startsRun(prev, m, newDay)} showAvatar={endsRun(m, next)} adminIds={adminIds} />
            </Fragment>
          );
        })}
      </div>

      {market && <CvChip chatId={c.id} name={c.peer?.name ?? c.title} />}
      <Composer chatId={c.id} group={group} />
    </Screen>
  );
}

/** True when this message begins a run of messages from the same person (so the name is shown once). */
function startsRun(prev: Message | undefined, m: Message, newDay: boolean): boolean {
  return newDay || !prev || prev.type === 'system' || prev.sender.id !== m.sender.id;
}

/** True when this message is the last of a run by the same person (so the picture is shown once, beside it). */
function endsRun(m: Message, next: Message | undefined): boolean {
  return !next || next.type === 'system' || next.sender.id !== m.sender.id || !sameDay(m.createdAt, next.createdAt);
}

/** Green strip under the group header (design: "Group video call · 3 people are in" with a Join button). */
function CallStrip({ chatId }: { chatId: string }) {
  const { t } = useTranslation();
  return (
    <Link to={paths.call.group(chatId)} className="flex h-12 flex-none items-center gap-2.5 bg-ptGreen-600 pl-4 pr-3 text-[13px] font-bold text-white">
      <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full bg-online-soft" />
      <span className="min-w-0 flex-1 truncate">{t('chats.chat.callStrip')}</span>
      <span className="flex h-8 flex-none items-center rounded-2xl bg-white px-3.5 font-extrabold text-ptGreen-600">{t('chats.chat.callStart')}</span>
    </Link>
  );
}

/** The thin white bar with only a back button, for the moments when the chat is not there yet (loading, error). */
function PlainBar() {
  return (
    <header className="flex h-[68px] flex-none items-center border-b border-line bg-white pl-2 pr-3 pt-3">
      <BackButton fallback="/chats" />
    </header>
  );
}

function Header({ chat, meId }: { chat: ChatDetail; meId: string }) {
  const { t } = useTranslation();
  const group = chat.kind === 'group';
  const peer = chat.peer;

  const others = chat.members.filter((m) => m.user.id !== meId).map((m) => firstName(m.user.name));
  const names = others.slice(0, 3).join(', ');
  const subtitle = group
    ? others.length > 3
      ? t('chats.chat.groupPeopleMore', { names, count: others.length - 3 })
      : t('chats.chat.groupPeople', { names })
    : chat.peerOnline
      ? t('chats.chat.active')
      : '';

  const titleLink = group ? paths.chatInfo(chat.id) : peer ? paths.profile(peer.id, meId) : paths.chatInfo(chat.id);
  const voiceTo = group ? paths.call.group(chat.id) : peer ? paths.call.voice(peer.id) : null;
  const videoTo = group ? paths.call.group(chat.id) : peer ? paths.call.video(peer.id) : null;
  const online = chat.peerOnline && !group;

  // The design: back arrow, the picture, the name with a small line under it, then a phone and a video button in green.
  return (
    <header className={cn('flex h-[68px] flex-none items-center gap-1.5 bg-white pl-2 pr-2 pt-3', !group && 'border-b border-line')}>
      <BackButton fallback="/chats" />
      <Link to={titleLink} aria-label={group ? t('chats.chat.groupInfo') : undefined} className="flex min-w-0 flex-1 items-center gap-2.5">
        {group ? (
          <GroupAvatar photoUrl={chat.photoUrl} members={chat.preview} size={40} square />
        ) : peer ? (
          <Avatar user={peer} size={40} online={chat.peerOnline} />
        ) : (
          <Avatar user={{ id: chat.id, name: chat.title }} size={40} />
        )}
        <div className="flex min-w-0 flex-col">
          <h1 className="m-0 truncate text-base font-extrabold leading-[normal] text-ink">{chat.title}</h1>
          {subtitle && <span className={cn('truncate text-xs leading-[normal]', online ? 'font-semibold text-active' : 'text-muted')}>{subtitle}</span>}
        </div>
      </Link>
      {voiceTo && (
        <IconLink to={voiceTo} label={group ? t('chats.chat.groupVoiceCall') : t('chats.chat.voiceCall')} className="text-ptGreen-600">
          <Fa name="phone" strokeWidth={2.1} className="text-[21px]" />
        </IconLink>
      )}
      {videoTo && (
        <IconLink to={videoTo} label={group ? t('chats.chat.groupVideoCall') : t('chats.chat.videoCall')} className="text-ptGreen-600">
          <Fa name="video" strokeWidth={2.1} className="text-[23px]" />
        </IconLink>
      )}
    </header>
  );
}
