import type { ChatDetail } from '@banglarmokh/contracts';
import { Bell, BellOff, Camera, Flag, LogOut, Pencil, Phone, UserPlus, Video } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { FriendPickList } from '@/components/friends/FriendPickList';
import { Screen } from '@/components/layout/Screen';
import { Avatar, GroupAvatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Loading } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useChat, useGroupAdmin } from '@/lib/api/hooks/chats';
import { useFriends } from '@/lib/api/hooks/friends';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { ACCEPT, checkFile, uploadFile } from '@/lib/upload';

/** Screen 15: group details. Everyone can see the members; admins can manage them. */
export function GroupInfo() {
  const { id } = useParams();
  const { t } = useTranslation();
  const chat = useChat(id);

  if (chat.isPending) {
    return (
      <Screen className="bg-page">
        <TopBar title={t('chats.info.title')} fallback={id ? paths.chat(id) : '/chats'} line={false} className="pt-3" />
        <Loading />
      </Screen>
    );
  }
  if (chat.isError) {
    return (
      <Screen className="bg-page">
        <TopBar title={t('chats.info.title')} fallback={id ? paths.chat(id) : '/chats'} line={false} className="pt-3" />
        <ErrorState error={chat.error} onRetry={() => void chat.refetch()} />
      </Screen>
    );
  }
  // A one-to-one chat has no group info: the person's profile is the right page.
  if (chat.data.kind === 'direct') return <Navigate to={chat.data.peer ? `/u/${chat.data.peer.id}` : paths.chat(chat.data.id)} replace />;
  return <Details chat={chat.data} />;
}

function Details({ chat }: { chat: ChatDetail }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const navigate = useNavigate();
  const admin = useGroupAdmin(chat.id);
  const photoInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(chat.title);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ChatDetail['members'][number] | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  if (!me) return null;
  const isAdmin = chat.viewerRole === 'admin';
  const canEdit = isAdmin || !chat.adminsOnlyEdit;
  const admins = chat.members.filter((m) => m.role === 'admin').length;
  const fail = (e: unknown) => toast.error(errorText(e));

  const saveName = () => {
    const next = name.trim();
    if (next.length < 2) return;
    if (next === chat.title) {
      setEditing(false);
      return;
    }
    admin.update.mutate(
      { name: next },
      {
        onSuccess: () => {
          setEditing(false);
          toast.show(t('chats.info.nameSaved'));
        },
        onError: fail,
      },
    );
  };

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile('image', file);
    if (problem) {
      setError(t(`common.media.${problem}`));
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const photoUrl = await uploadFile('image', file, file.name);
      await admin.update.mutateAsync({ photoUrl });
      toast.show(t('chats.info.photoSaved'));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Screen className="bg-page">
      <TopBar title={t('chats.info.title')} fallback={paths.chat(chat.id)} line={false} className="pt-3" />
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-5">
        <section className="flex flex-none flex-col items-center gap-3 bg-white px-4 pb-[18px] pt-2">
          <div className="relative h-28 w-28">
            <GroupAvatar photoUrl={chat.photoUrl} members={chat.preview} size={112} square />
            {canEdit && (
              <>
                <button
                  type="button"
                  aria-label={t('chats.info.changePhoto')}
                  disabled={uploading}
                  onClick={() => photoInput.current?.click()}
                  className="on-dark absolute -bottom-1.5 -right-1.5 flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-white bg-brand text-white"
                >
                  <Camera size={18} strokeWidth={2.2} aria-hidden="true" />
                </button>
                <input ref={photoInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPhoto(e)} />
              </>
            )}
          </div>

          {editing ? (
            <form
              className="flex w-full gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
            >
              <label htmlFor="group-title" className="sr-only-label">
                {t('chats.info.nameLabel')}
              </label>
              <input
                id="group-title"
                value={name}
                maxLength={60}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                className="h-[46px] min-w-0 flex-1 rounded-xl border-[1.5px] border-brand px-3 text-center text-[17px] font-extrabold outline-none"
              />
              <Button type="submit" size="md" className="h-[46px] rounded-xl px-4 text-[14px]" disabled={name.trim().length < 2} loading={admin.update.isPending}>
                {t('chats.info.save')}
              </Button>
            </form>
          ) : canEdit ? (
            <button type="button" aria-label={t('chats.info.editName')} onClick={() => setEditing(true)} className="flex min-h-11 items-center gap-2 px-2 py-1 text-[21px] font-extrabold">
              <span className="break-words">{chat.title}</span>
              <Pencil size={18} strokeWidth={2.2} className="flex-none text-brand" aria-hidden="true" />
            </button>
          ) : (
            <h2 className="m-0 px-2 py-1 text-center text-[21px] font-extrabold">{chat.title}</h2>
          )}
          <p className="m-0 -mt-1.5 text-center text-[13px] text-muted">{t('chats.info.meta', { count: chat.memberCount, name: chat.createdBy?.name ?? '' })}</p>
          {error && <InlineError>{error}</InlineError>}

          <div className="flex w-full gap-2">
            <Action to={paths.call.group(chat.id)} label={t('chats.info.audio')} icon={<Phone size={20} strokeWidth={2.2} aria-hidden="true" />} />
            <Action to={paths.call.group(chat.id)} label={t('chats.info.video')} icon={<Video size={21} strokeWidth={2.2} aria-hidden="true" />} />
            <Action onClick={() => setAdding(true)} label={t('chats.info.add')} icon={<UserPlus size={20} strokeWidth={2.2} aria-hidden="true" />} />
            <Action
              onClick={() => admin.mute.mutate(!chat.muted, { onError: fail })}
              pressed={chat.muted}
              label={chat.muted ? t('chats.info.muted') : t('chats.info.mute')}
              icon={chat.muted ? <BellOff size={20} strokeWidth={2.2} aria-hidden="true" /> : <Bell size={20} strokeWidth={2.2} aria-hidden="true" />}
            />
          </div>
        </section>

        <section aria-labelledby="members-title" className="flex-none bg-white px-2 pb-2 pt-3.5">
          <div className="flex items-center px-2 pb-1.5">
            <h2 id="members-title" className="m-0 flex-1 text-[15px] font-extrabold">
              {t('chats.info.members')}
            </h2>
            <span className="text-[13px] font-semibold text-muted">{t('chats.info.admins', { count: admins })}</span>
          </div>
          <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center gap-3 rounded-[14px] p-2 text-left active:bg-page">
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-brand-tint text-brand">
              <UserPlus size={20} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className="text-[15px] font-extrabold text-brand">{t('chats.info.addMembers')}</span>
          </button>
          <ul className="m-0 list-none p-0">
            {chat.members.map((m) => {
              const self = m.user.id === me.id;
              return (
                <li key={m.user.id} className="flex items-center gap-3 p-2">
                  <Link to={paths.profile(m.user.id, me.id)} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar user={m.user} size={44} />
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <span className="truncate text-[15px] font-bold">
                        {m.user.name}
                        {self && <span className="ml-1 font-medium text-muted-2">{t('chats.info.youTag')}</span>}
                      </span>
                      {m.user.city && <span className="truncate text-[12px] text-muted">{cityLabel(t, m.user.city)}</span>}
                    </span>
                  </Link>
                  {m.role === 'admin' && <span className="flex h-[26px] flex-none items-center rounded-[13px] bg-brand-tint px-2.5 text-[11px] font-extrabold text-brand">{t('chats.info.admin')}</span>}
                  {isAdmin && m.role !== 'admin' && (
                    <button
                      type="button"
                      disabled={admin.makeAdmin.isPending}
                      onClick={() => admin.makeAdmin.mutate(m.user.id, { onError: fail })}
                      className="h-9 flex-none rounded-full border-[1.5px] border-line-2 bg-white px-3 text-[12px] font-extrabold text-ink"
                    >
                      {t('chats.info.makeAdmin')}
                    </button>
                  )}
                  {isAdmin && !self && (
                    <button type="button" onClick={() => setRemoving(m)} className="h-9 flex-none rounded-full px-2 text-[12px] font-extrabold text-accent-dark">
                      {t('chats.info.remove')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex min-h-14 flex-none items-center gap-3 bg-white px-4 py-1.5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-bold">{t('chats.info.lockTitle')}</span>
            <span className="text-[12px] text-muted">{t('chats.info.lockBody')}</span>
          </div>
          <Switch
            label={t('chats.info.lockTitle')}
            checked={chat.adminsOnlyEdit}
            disabled={!isAdmin || admin.update.isPending}
            onChange={(value) => admin.update.mutate({ adminsOnlyEdit: value }, { onError: fail })}
          />
        </section>

        <section className="flex-none bg-white px-2 py-1">
          <button type="button" onClick={() => setLeaving(true)} className="flex min-h-[52px] w-full items-center gap-3 px-2 text-[15px] font-extrabold text-accent-dark">
            <LogOut size={20} strokeWidth={2.2} aria-hidden="true" />
            {t('chats.info.leave')}
          </button>
          <Link to={paths.report('chat', chat.id)} className="flex min-h-[52px] items-center gap-3 px-2 text-[15px] font-extrabold text-accent-dark">
            <Flag size={20} strokeWidth={2.2} aria-hidden="true" />
            {t('chats.info.report')}
          </Link>
        </section>
      </main>

      <AddMembersSheet chat={chat} open={adding} onClose={() => setAdding(false)} />

      <ConfirmSheet
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={t('chats.info.removeTitle', { name: removing?.user.name ?? '' })}
        body={t('chats.info.removeBody')}
        confirm={t('chats.info.removeYes')}
        danger
        busy={admin.removeMember.isPending}
        onConfirm={() => {
          if (!removing) return;
          admin.removeMember.mutate(removing.user.id, {
            onSuccess: () => setRemoving(null),
            onError: (e) => {
              setRemoving(null);
              fail(e);
            },
          });
        }}
      />

      <ConfirmSheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('chats.info.leaveTitle')}
        body={t('chats.info.leaveBody')}
        confirm={t('chats.info.leaveYes')}
        danger
        busy={admin.removeMember.isPending}
        onConfirm={() =>
          admin.removeMember.mutate(me.id, {
            onSuccess: () => navigate('/chats', { replace: true }),
            onError: (e) => {
              setLeaving(false);
              fail(e);
            },
          })
        }
      />
    </Screen>
  );
}

/** One of the four square buttons under the group name (design: 64px high, green icon, small label). */
function Action({ label, icon, to, onClick, pressed }: { label: string; icon: ReactNode; to?: string; onClick?: () => void; pressed?: boolean }) {
  const look = cn('flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl text-[12px] font-extrabold', pressed ? 'on-dark bg-brand text-white' : 'bg-page text-brand');
  if (to) {
    return (
      <Link to={to} className={look}>
        {icon}
        {label}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} className={look}>
      {icon}
      {label}
    </button>
  );
}

/** Pick friends who are not in the group yet and add them. */
function AddMembersSheet({ chat, open, onClose }: { chat: ChatDetail; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const friends = useFriends();
  const admin = useGroupAdmin(chat.id);
  const [picked, setPicked] = useState<string[]>([]);
  const inGroup = new Set(chat.members.map((m) => m.user.id));
  const candidates = (friends.data?.items ?? []).filter((f) => !inGroup.has(f.user.id));

  const toggle = (userId: string) => setPicked((list) => (list.includes(userId) ? list.filter((x) => x !== userId) : [...list, userId]));
  const close = () => {
    setPicked([]);
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title={t('chats.info.addTitle')}>
      <h2 className="m-0 mb-3 text-[18px] font-extrabold" aria-hidden="true">
        {t('chats.info.addTitle')}
      </h2>
      <div className="-mx-2 max-h-[44dvh] overflow-y-auto">
        {friends.isPending && <Loading />}
        {friends.isSuccess && candidates.length === 0 && <EmptyState body={t('chats.info.addNone')} />}
        <FriendPickList friends={candidates} selected={new Set(picked)} onPick={(f) => toggle(f.user.id)} label={t('chats.newGroup.friends')} />
      </div>
      <Button
        size="lg"
        full
        className="mt-3"
        disabled={picked.length === 0}
        loading={admin.addMembers.isPending}
        onClick={() =>
          admin.addMembers.mutate(picked, {
            onSuccess: () => {
              toast.show(t('chats.info.added'));
              close();
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      >
        {t('chats.info.addConfirm')}
      </Button>
    </Sheet>
  );
}
