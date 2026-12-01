import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { Sheet } from '@/components/ui/Sheet';
import { Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useChatList, useOpenDirectChat, useSharePost } from '@/lib/api/hooks/chats';
import { useFriends } from '@/lib/api/hooks/friends';
import { errorText } from '@/lib/error-text';

interface Props {
  postId: string | null;
  onClose: () => void;
}

/** "Send" under a post: pick a friend or group chat and the post is sent there as a message. */
export function SharePostSheet({ postId, onClose }: Props) {
  const { t } = useTranslation();
  const open = postId !== null;
  const [q, setQ] = useState('');
  const chats = useChatList('all');
  const friends = useFriends();
  const openDirect = useOpenDirectChat();
  const share = useSharePost();

  const needle = q.trim().toLowerCase();
  const groups = useMemo(
    () => (chats.data?.items ?? []).filter((c) => c.kind === 'group' && c.title.toLowerCase().includes(needle)),
    [chats.data, needle],
  );
  const people = useMemo(
    () => (friends.data?.items ?? []).filter((f) => f.user.name.toLowerCase().includes(needle)),
    [friends.data, needle],
  );

  const sendTo = async (name: string, chatId: string | Promise<string>) => {
    if (!postId) return;
    try {
      const id = await chatId;
      await share.mutateAsync({ chatId: id, postId });
      toast.show(t('post.share.sent', { name }));
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const busy = share.isPending || openDirect.isPending;
  const loading = chats.isLoading || friends.isLoading;

  return (
    <Sheet open={open} onClose={onClose} title={t('post.share.title')}>
      <h2 className="m-0 mb-3 text-[18px] font-extrabold" aria-hidden="true">
        {t('post.share.title')}
      </h2>
      <div className="relative mb-3">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-2" aria-hidden="true" />
        <label htmlFor="share-q" className="sr-only-label">
          {t('post.share.search')}
        </label>
        <input
          id="share-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('post.share.search')}
          maxLength={40}
          className="h-11 w-full rounded-full bg-page pl-10 pr-4 text-[15px] outline-none"
        />
      </div>
      <div className="-mx-2 max-h-[46dvh] overflow-y-auto">
        {loading && <Loading />}
        {!loading && groups.length === 0 && people.length === 0 && <p className="m-0 px-4 py-8 text-center text-[14px] leading-5 text-muted">{t('post.share.empty')}</p>}
        <ul className="m-0 list-none p-0">
          {groups.map((c) => (
            <li key={c.id}>
              <button type="button" disabled={busy} onClick={() => void sendTo(c.title, c.id)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left active:bg-page">
                <GroupAvatar photoUrl={c.photoUrl} members={c.preview} size={44} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{c.title}</span>
              </button>
            </li>
          ))}
          {people.map((f) => (
            <li key={f.user.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendTo(f.user.name, openDirect.mutateAsync(f.user.id).then((c) => c.id))}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left active:bg-page"
              >
                <Avatar user={f.user} size={44} online={f.online} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{f.user.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
