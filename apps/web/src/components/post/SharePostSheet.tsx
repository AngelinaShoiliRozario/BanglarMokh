import type { Post } from '@banglarmokh/contracts';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { brand } from '@/brand';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { Note } from '@/components/ui/Note';
import { SearchField } from '@/components/ui/SearchField';
import { Sheet } from '@/components/ui/Sheet';
import { Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useChatList, useOpenDirectChat, useSharePost } from '@/lib/api/hooks/chats';
import { useFriends } from '@/lib/api/hooks/friends';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';

interface Props {
  /** The post to share, or null while the pop-up is closed. */
  post: Pick<Post, 'id' | 'audience'> | null;
  onClose: () => void;
}

/**
 * "Share" under a post (the Share button of the design). Three ways:
 *  - copy the link, and the phone's own share menu: only for public posts (a friends-only or group post
 *    could not be opened by the people who get the link, so we do not offer it);
 *  - send the post to a friend or a group chat as a message.
 * The link is always built from our own address and the post id: it never contains the text of the post.
 */
export function SharePostSheet({ post, onClose }: Props) {
  const { t } = useTranslation();
  const open = post !== null;
  const postId = post?.id ?? null;
  const isPublic = post?.audience === 'public';
  const [q, setQ] = useState('');
  const chats = useChatList('all');
  const friends = useFriends();
  const openDirect = useOpenDirectChat();
  const share = useSharePost();

  const needle = q.trim().toLowerCase();
  const groups = useMemo(() => (chats.data?.items ?? []).filter((c) => c.kind === 'group' && c.title.toLowerCase().includes(needle)), [chats.data, needle]);
  const people = useMemo(() => (friends.data?.items ?? []).filter((f) => f.user.name.toLowerCase().includes(needle)), [friends.data, needle]);

  const link = postId ? `${window.location.origin}${paths.post(encodeURIComponent(postId))}` : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.show(t('post.share.copied'));
      onClose();
    } catch {
      // No permission, or an insecure page: say so instead of pretending it worked.
      toast.error(t('post.share.copyFailed'));
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: t('post.share.nativeTitle', { app: brand.name }), url: link });
      onClose();
    } catch (e) {
      // Closing the phone's share menu is not a problem.
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast.error(t('common.errors.generic'));
    }
  };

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
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Sheet open={open} onClose={onClose} title={t('post.share.title')}>
      <h3 aria-hidden="true" className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-ink">
        {t('post.share.title')}
      </h3>

      {isPublic ? (
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button icon={<Fa name="link" strokeWidth={2.2} className="text-base" />} onClick={() => void copy()}>
            {t('post.share.copyLink')}
          </Button>
          {canNativeShare && (
            <Button variant="soft" icon={<Fa name="share" strokeWidth={2.2} className="text-base" />} onClick={() => void nativeShare()}>
              {t('post.share.moreApps')}
            </Button>
          )}
        </div>
      ) : (
        <Note icon="lock" role={null} className="mt-4">
          {t('post.share.noLink')}
        </Note>
      )}

      <h4 className="m-0 mb-2.5 mt-5 text-[13px] font-extrabold text-muted">{t('post.share.sendInChat')}</h4>
      <SearchField value={q} onChange={setQ} label={t('post.share.search')} placeholder={t('post.share.search')} />
      <div className="-mx-2 mt-2 max-h-[34dvh] overflow-y-auto">
        {loading && <Loading className="py-6" />}
        {!loading && groups.length === 0 && people.length === 0 && <p className="m-0 px-4 py-6 text-center text-sm leading-5 text-muted">{t('post.share.empty')}</p>}
        <ul className="m-0 list-none p-0">
          {groups.map((c) => (
            <li key={c.id}>
              <button type="button" disabled={busy} onClick={() => void sendTo(c.title, c.id)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50 disabled:opacity-60">
                <GroupAvatar photoUrl={c.photoUrl} members={c.preview} size={44} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">{c.title}</span>
              </button>
            </li>
          ))}
          {people.map((f) => (
            <li key={f.user.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendTo(f.user.name, openDirect.mutateAsync(f.user.id).then((c) => c.id))}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50 disabled:opacity-60"
              >
                <Avatar user={f.user} size={44} online={f.online} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">{f.user.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
