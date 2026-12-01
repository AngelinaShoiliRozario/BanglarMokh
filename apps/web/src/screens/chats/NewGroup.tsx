import type { Friend } from '@banglarmokh/contracts';
import { Camera, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { FriendPickList } from '@/components/friends/FriendPickList';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/SearchField';
import { EmptyState, ErrorState, InlineError, Loading } from '@/components/ui/States';
import { TopBar } from '@/components/ui/TopBar';
import { useCreateGroupChat } from '@/lib/api/hooks/chats';
import { useFriends } from '@/lib/api/hooks/friends';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { ACCEPT, checkFile, uploadFile, useObjectUrl } from '@/lib/upload';

const MIN_FRIENDS = 2;

/** Screen 11: pick at least two friends, give the group a name and an optional photo. */
export function NewGroup() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const friends = useFriends();
  const create = useCreateGroupChat();
  const photoInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<Friend[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useObjectUrl(photo);

  const ids = new Set(chosen.map((f) => f.user.id));
  const needle = q.trim().toLowerCase();
  const visible = (friends.data?.items ?? []).filter((f) => f.user.name.toLowerCase().includes(needle));
  const valid = chosen.length >= MIN_FRIENDS && name.trim().length >= 2;

  const toggle = (f: Friend) => setChosen((list) => (list.some((x) => x.user.id === f.user.id) ? list.filter((x) => x.user.id !== f.user.id) : [...list, f]));

  const onPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile('image', file);
    if (problem) {
      setError(t(`common.media.${problem}`));
      return;
    }
    setError(null);
    setPhoto(file);
  };

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const photoUrl = photo ? await uploadFile('image', photo, photo.name) : undefined;
      const chat = await create.mutateAsync({ name: name.trim(), memberIds: chosen.map((f) => f.user.id), ...(photoUrl ? { photoUrl } : {}) });
      navigate(paths.chat(chat.id), { replace: true });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen className="bg-white">
      <TopBar
        fallback="/chats"
        title={t('chats.newGroup.title')}
        subtitle={t('chats.newGroup.count', { count: chosen.length })}
        className="h-[68px] bg-transparent pl-2 pr-3 pt-3"
        right={
          <Button size="sm" className="h-10 flex-none rounded-full px-[18px] text-[15px]" disabled={!valid} loading={busy} onClick={() => void submit()}>
            {t('chats.newGroup.create')}
          </Button>
        }
      />

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex flex-none items-center gap-3.5 p-4">
          <button
            type="button"
            aria-label={t('chats.newGroup.photoButton')}
            onClick={() => photoInput.current?.click()}
            className="flex h-[72px] w-[72px] flex-none items-center justify-center overflow-hidden rounded-[24px] bg-brand-tint text-brand"
          >
            {preview ? <img src={preview} alt={t('chats.newGroup.photoAlt')} className="h-full w-full object-cover" /> : <Camera size={28} strokeWidth={2.2} aria-hidden="true" />}
          </button>
          <input ref={photoInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} aria-hidden="true" onChange={onPhoto} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="group-name" className="text-[13px] font-bold text-muted">
              {t('chats.newGroup.name')}
            </label>
            <input
              id="group-name"
              value={name}
              maxLength={60}
              autoComplete="off"
              placeholder={t('chats.newGroup.namePlaceholder')}
              onChange={(e) => setName(e.target.value)}
              className="h-12 w-full rounded-[14px] border-[1.5px] border-brand px-3.5 text-[16px] font-bold outline-none"
            />
          </div>
        </div>

        <ul aria-label={t('chats.newGroup.chosen')} className="no-scrollbar m-0 flex min-h-11 flex-none list-none gap-2 overflow-x-auto px-4 pb-3">
          {chosen.map((f) => (
            <li key={f.user.id} className="flex-none">
              <button
                type="button"
                aria-label={t('chats.newGroup.removeChip', { name: f.user.name })}
                onClick={() => toggle(f)}
                className="flex h-10 items-center gap-2 rounded-full bg-brand-tint pl-1 pr-2.5 text-[13px] font-bold text-brand"
              >
                <Avatar user={f.user} size={32} />
                {firstName(f.user.name)}
                <X size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>

        <div className="flex-none px-4 pb-2">
          <SearchField value={q} onChange={setQ} label={t('chats.newGroup.searchLabel')} />
        </div>
        <h2 className="m-0 flex-none px-4 pb-1 pt-2 text-[13px] font-extrabold text-muted">{t('chats.newGroup.friends')}</h2>

        <div className="flex-1 px-2 pb-3">
          {friends.isPending && <Loading />}
          {friends.isError && <ErrorState error={friends.error} onRetry={() => void friends.refetch()} />}
          {friends.isSuccess && friends.data.items.length === 0 && <EmptyState body={t('chats.newGroup.noFriends')} />}
          <FriendPickList friends={visible} selected={ids} onPick={toggle} label={t('chats.newGroup.friends')} />
          {!valid && friends.isSuccess && friends.data.items.length > 0 && <p className="m-0 mt-2 px-2 text-[13px] text-muted">{t('chats.newGroup.needTwo')}</p>}
          {error && (
            <div className="mt-3 px-2">
              <InlineError>{error}</InlineError>
            </div>
          )}
        </div>

        <p className="m-0 mt-auto flex-none border-t border-line px-4 pb-[22px] pt-2.5 text-[13px] leading-[19px] text-muted">{t('chats.newGroup.note')}</p>
      </main>
    </Screen>
  );
}
