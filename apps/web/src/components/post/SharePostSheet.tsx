import type { Post } from '@banglarmokh/contracts';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { brand } from '@/brand';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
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
      <h3 aria-hidden="true" className="m-0 pr-10 text-base font-bold text-slate-900">
        {t('post.share.title')}
      </h3>

      {isPublic ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void copy()} className="flex items-center justify-center gap-1.5 rounded-xl bg-ptGreen-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-ptGreen-700">
            <Fa name="link" /> {t('post.share.copyLink')}
          </button>
          {canNativeShare && (
            <button type="button" onClick={() => void nativeShare()} className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-200">
              <Fa name="share" /> {t('post.share.moreApps')}
            </button>
          )}
        </div>
      ) : (
        <p className="m-0 mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-2.5 text-[11px] font-medium leading-snug text-amber-800">
          <Fa name="lock" className="mt-0.5" />
          {t('post.share.noLink')}
        </p>
      )}

      <h4 className="m-0 mt-4 text-xs font-bold text-slate-800">{t('post.share.sendInChat')}</h4>
      <div className="relative mt-2">
        <Fa name="magnifying-glass" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500" />
        <label htmlFor="share-q" className="sr-only-label">
          {t('post.share.search')}
        </label>
        <input
          id="share-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('post.share.search')}
          maxLength={40}
          className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs outline-none focus:border-ptGreen-600"
        />
      </div>
      <div className="-mx-2 mt-2 max-h-[34dvh] overflow-y-auto">
        {loading && <Loading className="py-6" />}
        {!loading && groups.length === 0 && people.length === 0 && <p className="m-0 px-4 py-6 text-center text-xs leading-5 text-slate-600">{t('post.share.empty')}</p>}
        <ul className="m-0 list-none p-0">
          {groups.map((c) => (
            <li key={c.id}>
              <button type="button" disabled={busy} onClick={() => void sendTo(c.title, c.id)} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50">
                <GroupAvatar photoUrl={c.photoUrl} members={c.preview} size={40} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">{c.title}</span>
              </button>
            </li>
          ))}
          {people.map((f) => (
            <li key={f.user.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendTo(f.user.name, openDirect.mutateAsync(f.user.id).then((c) => c.id))}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
              >
                <Avatar user={f.user} size={40} online={f.online} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">{f.user.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
