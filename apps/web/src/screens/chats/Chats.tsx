import type { Conversation } from '@banglarmokh/contracts';
import { BellOff } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { FriendPickList } from '@/components/friends/FriendPickList';
import { Screen } from '@/components/layout/Screen';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { FilterPills } from '@/components/ui/Chip';
import { Fa } from '@/components/ui/Fa';
import { IconButton, IconLink } from '@/components/ui/IconButton';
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
      <header className="flex flex-none flex-col gap-3 px-4 pb-2 pt-3.5">
        <div className="flex h-11 items-center gap-2">
          <h1 className="m-0 flex-1 text-[28px] font-extrabold tracking-[-0.6px] text-ink">{t('chats.title')}</h1>
          <IconLink to={paths.newGroup} tone="tile" label={t('chats.actions.newGroup')}>
            <Fa name="user-plus" strokeWidth={2.1} className="text-[21px]" />
          </IconLink>
          <IconButton tone="brand" label={t('chats.actions.newMessage')} onClick={() => setCompose(true)}>
            <Fa name="pen-to-square" strokeWidth={2.2} className="text-xl" />
          </IconButton>
        </div>
        <SearchField value={q} onChange={setQ} label={t('chats.searchLabel')} placeholder={t('chats.search')} />
      </header>

      {online.length > 0 && !search && tab === 'all' && (
        <section aria-label={t('chats.onlineLabel')} className="flex-none">
          <ul className="no-scrollbar m-0 flex list-none gap-3.5 overflow-x-auto px-4 pb-3 pt-1.5">
            {online.map((f) => (
              <li key={f.user.id} className="flex-none">
                <button type="button" disabled={open.isPending} onClick={() => openWith(f.user.id)} className="flex w-[60px] flex-col items-center gap-[5px]">
                  <Avatar user={f.user} size={56} online />
                  <span className="w-full truncate text-center text-xs font-semibold text-muted">{firstName(f.user.name)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <FilterPills
        label={t('chats.tabsLabel')}
        value={tab}
        onChange={setTab}
        options={TABS.map((id) => ({ id, label: t(`chats.tabs.${id}`) }))}
        className="flex-none px-4 pb-2"
        pillClassName="h-[38px] px-4"
      />

      <main className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {list.isPending && <Loading />}
        {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.isSuccess && chats.length === 0 && <EmptyState body={emptyText} />}

        <ul className="m-0 list-none p-0">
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
    <Link to={paths.chat(chat.id)} className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-slate-50">
      {chat.kind === 'group' ? (
        <GroupAvatar photoUrl={chat.photoUrl} members={chat.preview} size={56} />
      ) : chat.peer ? (
        <Avatar user={chat.peer} size={56} online={chat.peerOnline} />
      ) : (
        <Avatar user={{ id: chat.id, name: chat.title }} size={56} />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="flex items-center gap-1.5">
          <span className={cn('min-w-0 flex-1 truncate text-[15px] text-ink', unread ? 'font-extrabold' : 'font-bold')}>{chat.title}</span>
          <span className={cn('flex-none text-xs', unread ? 'font-extrabold text-ptGreen-600' : 'font-bold text-muted-2')}>{time}</span>
        </span>
        <span className="flex items-center gap-1.5">
          {chat.context === 'marketplace' && <span className="flex h-5 flex-none items-center rounded-md bg-tone-0-bg px-1.5 text-[10px] font-extrabold text-tone-0-fg">{t('chats.market.tag')}</span>}
          <span className={cn('min-w-0 flex-1 truncate text-sm', unread ? 'font-bold text-ink' : 'font-medium text-muted')}>{previewText(t, chat, meId)}</span>
          {unread && (
            <span className="flex h-[22px] min-w-[22px] flex-none items-center justify-center rounded-full bg-ptGreen-600 px-1.5 text-xs font-extrabold text-white">
              <span aria-hidden="true">{chat.unreadCount > 99 ? '99+' : chat.unreadCount}</span>
              <span className="sr-only-label">{t('chats.unread', { count: chat.unreadCount })}</span>
            </span>
          )}
          {chat.muted && (
            <>
              <BellOff size={16} strokeWidth={2.2} className="flex-none text-muted-2" aria-hidden="true" />
              <span className="sr-only-label">{t('chats.muted')}</span>
            </>
          )}
        </span>
      </span>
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
      <h2 className="m-0 mb-3 pr-12 text-[21px] font-extrabold text-ink" aria-hidden="true">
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
