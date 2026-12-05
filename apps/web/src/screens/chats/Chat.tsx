import type { ChatDetail, Message } from '@banglarmokh/contracts';
import { Fragment, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Composer } from '@/components/chat/Composer';
import { MarketBanner, CvChip } from '@/components/chat/MarketTools';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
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
      <Screen className="bg-slate-50">
        <div className="flex-none border-b border-slate-200 bg-white p-3">
          <BackButton fallback="/chats" />
        </div>
        <ErrorState error={chat.error ?? history.error} onRetry={() => void Promise.all([chat.refetch(), history.refetch()])} />
      </Screen>
    );
  }
  if (!chat.data || history.isPending) {
    return (
      <Screen className="bg-slate-50">
        <div className="flex-none border-b border-slate-200 bg-white p-3">
          <BackButton fallback="/chats" />
        </div>
        <Loading />
      </Screen>
    );
  }

  const c = chat.data;
  const group = c.kind === 'group';
  const adminIds = new Set(c.members.filter((m) => m.role === 'admin').map((m) => m.user.id));
  const market = c.context === 'marketplace';

  return (
    <Screen className="bg-slate-50">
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
        className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5 text-xs"

      >
        {history.hasNextPage && (
          <div className="flex justify-center pb-1">
            <Button variant="soft" size="sm" className="rounded-full text-[11px]" loading={history.isFetchingNextPage} onClick={loadOlder}>
              {t('chats.chat.older')}
            </Button>
          </div>
        )}
        {messages.length === 0 && <p className="m-auto max-w-[260px] text-center text-xs leading-relaxed text-slate-600">{t('chats.chat.empty')}</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          return (
            <Fragment key={m.id}>
              {newDay && <div className="flex-none self-center rounded-full bg-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-600">{dayLabel(m.createdAt, t, i18n.language)}</div>}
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
    <Link to={paths.call.group(chatId)} className="flex flex-none items-center gap-2.5 border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-ptGreen-700">
      <span aria-hidden="true" className="h-2 w-2 flex-none rounded-full bg-emerald-500" />
      <span className="min-w-0 flex-1 truncate">{t('chats.chat.callStrip')}</span>
      <span className="flex-none rounded-full bg-ptGreen-600 px-3 py-1 text-[11px] font-extrabold text-white">{t('chats.chat.callStart')}</span>
    </Link>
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
  const callBtn = 'h-8 w-8 bg-emerald-50 text-xs text-ptGreen-600 hover:bg-emerald-100';

  // The design: back arrow, name and a small green line on the left, a phone and a video button on the right.
  return (
    <header className="flex flex-none items-center justify-between gap-2 border-b border-slate-200 bg-white p-3">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <BackButton fallback="/chats" />
        <Link to={titleLink} aria-label={group ? t('chats.chat.groupInfo') : undefined} className="flex min-w-0 flex-col">
          <h1 className="m-0 truncate text-sm font-bold text-slate-900">{chat.title}</h1>
          {subtitle && <span className={cn('truncate text-[11px] font-medium', chat.peerOnline && !group ? 'text-emerald-600' : 'text-slate-500')}>{subtitle}</span>}
        </Link>
      </div>
      <div className="flex flex-none gap-1.5">
        {voiceTo && (
          <IconLink to={voiceTo} label={group ? t('chats.chat.groupVoiceCall') : t('chats.chat.voiceCall')} className={callBtn}>
            <Fa name="phone" />
          </IconLink>
        )}
        {videoTo && (
          <IconLink to={videoTo} label={group ? t('chats.chat.groupVideoCall') : t('chats.chat.videoCall')} className={callBtn}>
            <Fa name="video" />
          </IconLink>
        )}
      </div>
    </header>
  );
}
