import type { Conversation } from '@banglarmokh/contracts';
import { BellOff } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { FriendPickList } from '@/components/friends/FriendPickList';
import { Screen } from '@/components/layout/Screen';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { SearchField } from '@/components/ui/SearchField';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useChatList, useOpenDirectChat, type ChatFilter } from '@/lib/api/hooks/chats';
import { useFriends } from '@/lib/api/hooks/friends';
import { chatListTime } from '@/lib/format';
import { previewText } from '@/lib/chat-text';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';
import { useDebounced } from '@/lib/use-debounced';

/** The small green pill buttons of the design ("Start Group Call" style). */
const PILL = 'flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-ptGreen-700 transition hover:bg-emerald-100';

const TABS: readonly ChatFilter[] = ['all', 'unread', 'groups'];

/** The "Chat" tab: all chats, with friends who are active now at the top. */
export function Chats() {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const navigate = useNavigate();
  const [tab, setTab] = useState<ChatFilter>('all');
  const [q, setQ] = useState('');
  const [compose, setCompose] = useState(false);
  const search = useDebounced(q.trim(), 300);
  const list = useChatList(tab, search);
  const friends = useFriends();
  const open = useOpenDirectChat();

  const online = (friends.data?.items ?? []).filter((f) => f.online).slice(0, 12);
  const chats = list.data?.items ?? [];

  const openWith = (userId: string) =>
    open.mutate(userId, {
      onSuccess: (chat) => {
        setCompose(false);
        navigate(paths.chat(chat.id));
      },
      onError: (e) => toast.error(errorText(e)),
    });

  const emptyText = search ? t('chats.emptySearch') : tab === 'unread' ? t('chats.emptyUnread') : tab === 'groups' ? t('chats.emptyGroups') : t('chats.empty');

  return (
    <Screen className="bg-white">
      <header className="flex-none space-y-2.5 border-b border-slate-100 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="m-0 text-base font-extrabold text-slate-900">{t('chats.title')}</h1>
          <div className="flex items-center gap-1.5">
            <Link to={paths.newGroup} className={PILL}>
              <Fa name="user-plus" className="text-ptGreen-600" />
              {t('chats.actions.newGroup')}
            </Link>
            <button type="button" onClick={() => setCompose(true)} className={PILL}>
              <Fa name="paper-plane" className="text-ptGreen-600" />
              {t('chats.actions.newMessage')}
            </button>
          </div>
        </div>

        <SearchField value={q} onChange={setQ} label={t('chats.searchLabel')} placeholder={t('chats.search')} />

        <div role="group" aria-label={t('chats.tabsLabel')} className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 text-xs font-bold">
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={cn('rounded-lg py-1.5 transition', tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
            >
              {t(`chats.tabs.${id}`)}
            </button>
          ))}
        </div>
      </header>

      {online.length > 0 && !search && tab === 'all' && (
        <section aria-label={t('chats.onlineLabel')} className="flex-none border-b border-slate-100">
          <ul className="no-scrollbar m-0 flex list-none gap-3 overflow-x-auto px-3.5 py-2.5">
            {online.map((f) => (
              <li key={f.user.id} className="flex-none">
                <button type="button" disabled={open.isPending} onClick={() => openWith(f.user.id)} className="flex w-14 flex-col items-center gap-1">
                  <Avatar user={f.user} size={48} online />
                  <span className="w-full truncate text-center text-[10px] font-semibold text-slate-600">{firstName(f.user.name)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <main className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        {list.isPending && <Loading />}
        {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.isSuccess && chats.length === 0 && <EmptyState body={emptyText} />}

        <ul className="m-0 list-none divide-y divide-slate-100 p-0">
          {chats.map((c) => (
            <li key={c.id}>
              <ChatRow chat={c} meId={meId ?? ''} />
            </li>
          ))}
        </ul>
      </main>

      <Sheet open={compose} onClose={() => setCompose(false)} title={t('chats.pickFriend')}>
        <NewMessageList onPick={openWith} busy={open.isPending} />
      </Sheet>
    </Screen>
  );
}

function ChatRow({ chat, meId }: { chat: Conversation; meId: string }) {
  const { t, i18n } = useTranslation();
  const unread = chat.unreadCount > 0;
  const time = chatListTime(chat.lastMessage?.createdAt ?? chat.updatedAt, t, i18n.language);
  return (
    <Link to={paths.chat(chat.id)} className="flex items-center gap-3 p-3.5 transition hover:bg-slate-50">
      {chat.kind === 'group' ? (
        <GroupAvatar photoUrl={chat.photoUrl} members={chat.preview} size={48} />
      ) : chat.peer ? (
        <Avatar user={chat.peer} size={48} online={chat.peerOnline} />
      ) : (
        <Avatar user={{ id: chat.id, name: chat.title }} size={48} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-bold text-slate-900">{chat.title}</span>
          <span className={cn('flex-none text-[11px]', unread ? 'font-semibold text-ptGreen-600' : 'text-slate-500')}>{time}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5">
          {chat.context === 'marketplace' && <span className="flex-none rounded-sm bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">{t('chats.market.tag')}</span>}
          <span className={cn('min-w-0 flex-1 truncate text-xs', unread ? 'font-semibold text-slate-700' : 'text-slate-500')}>{previewText(t, chat, meId)}</span>
          {chat.muted && (
            <>
              <BellOff size={14} strokeWidth={2.2} className="flex-none text-slate-500" aria-hidden="true" />
              <span className="sr-only-label">{t('chats.muted')}</span>
            </>
          )}
        </span>
      </span>
      {unread && (
        <span className="flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-ptGreen-600 px-1 text-[10px] font-bold text-white">
          <span aria-hidden="true">{chat.unreadCount > 99 ? '99+' : chat.unreadCount}</span>
          <span className="sr-only-label">{t('chats.unread', { count: chat.unreadCount })}</span>
        </span>
      )}
    </Link>
  );
}

/** "New message": choose a friend to start a chat with. */
function NewMessageList({ onPick, busy }: { onPick: (userId: string) => void; busy: boolean }) {
  const { t } = useTranslation();
  const friends = useFriends();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const items = (friends.data?.items ?? []).filter((f) => f.user.name.toLowerCase().includes(needle));
  return (
    <>
      <h2 className="m-0 mb-3 pr-10 text-base font-bold text-slate-900" aria-hidden="true">
        {t('chats.pickFriend')}
      </h2>
      <SearchField value={q} onChange={setQ} label={t('chats.newGroup.searchLabel')} className="mb-3" />
      <div className="-mx-2 max-h-[46dvh] overflow-y-auto">
        {friends.isPending && <Loading />}
        {friends.isSuccess && friends.data.items.length === 0 && <EmptyState body={t('chats.noFriends')} />}
        <FriendPickList friends={items} disabled={busy ? new Set(items.map((f) => f.user.id)) : undefined} onPick={(f) => onPick(f.user.id)} label={t('chats.newGroup.friends')} />
      </div>
    </>
  );
}
