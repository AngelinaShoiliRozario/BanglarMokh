import type { Friend, FriendRequest, Suggestion } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { FilterPills } from '@/components/ui/Chip';
import { Fa } from '@/components/ui/Fa';
import { IconButton, IconLink } from '@/components/ui/IconButton';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useOpenDirectChat } from '@/lib/api/hooks/chats';
import {
  useAcceptRequest,
  useCancelRequest,
  useDeclineRequest,
  useFriendRequests,
  useFriends,
  useSendFriendRequest,
  useSuggestions,
} from '@/lib/api/hooks/friends';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel, districtLabel, lastActiveText, relativeTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

type Tab = 'requests' | 'suggestions' | 'all';
const TABS: readonly Tab[] = ['requests', 'suggestions', 'all'];

/** Screen 13: friend requests, people you may know, and your friends. */
export function Friends() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requests = useFriendRequests();
  const pending = requests.data?.items.length ?? 0;

  // The open tab lives in the address (?tab=...), so "Back" returns to the same tab.
  const asked = params.get('tab');
  const tab: Tab = TABS.find((x) => x === asked) ?? 'requests';
  const setTab = (next: Tab) => setParams(next === 'requests' ? {} : { tab: next }, { replace: true });

  return (
    <Screen className="bg-white">
      <header className="flex flex-none flex-col gap-3 px-4 pb-2.5 pt-3.5">
        <div className="flex h-11 items-center gap-2">
          <h1 className="m-0 flex-1 text-[28px] font-extrabold tracking-[-0.6px] text-ink">{t('friends.title')}</h1>
          <IconLink to="/search" label={t('friends.searchPeople')} tone="tile">
            <Fa name="magnifying-glass" strokeWidth={2.2} className="text-xl" />
          </IconLink>
        </div>
        <FilterPills
          label={t('friends.tabsLabel')}
          value={tab}
          onChange={setTab}
          options={[
            { id: 'requests', label: pending > 0 ? t('friends.tabs.requestsCount', { count: pending }) : t('friends.tabs.requests') },
            { id: 'suggestions', label: t('friends.tabs.suggestions') },
            { id: 'all', label: t('friends.tabs.all') },
          ]}
        />
      </header>

      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 pb-4 pt-1 [&>*]:flex-none">
        {tab === 'requests' && <RequestsPanel />}
        {tab === 'suggestions' && <SuggestionsPanel />}
        {tab === 'all' && <FriendsPanel onFindPeople={() => setTab('suggestions')} />}
      </main>
    </Screen>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="m-0 py-1 text-[13px] font-extrabold text-muted">{children}</h2>;
}

/* ---------- requests ---------- */

type Handled = { status: 'ok' | 'no'; request: FriendRequest };

function RequestsPanel() {
  const { t } = useTranslation();
  const requests = useFriendRequests();
  const accept = useAcceptRequest();
  const decline = useDeclineRequest();
  // A handled request disappears from the server list, but its row stays so the person sees what happened.
  const [handled, setHandled] = useState<Record<string, Handled>>({});

  if (requests.isPending) return <Loading />;
  if (requests.isError) return <ErrorState error={requests.error} onRetry={() => void requests.refetch()} />;

  const server = requests.data.items;
  const serverIds = new Set(server.map((r) => r.id));
  const kept = Object.values(handled)
    .map((h) => h.request)
    .filter((r) => !serverIds.has(r.id));
  const rows = [...server, ...kept].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const busy = accept.isPending || decline.isPending;

  const settle = (request: FriendRequest, status: Handled['status']) => setHandled((h) => ({ ...h, [request.id]: { status, request } }));

  if (rows.length === 0) return <EmptyState body={t('friends.noRequests')} />;

  return (
    <section aria-label={t('friends.requestsTitle')} className="flex flex-col gap-2.5">
      <SectionTitle>{t('friends.requestsTitle')}</SectionTitle>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {rows.map((r) => (
          <RequestRow
            key={r.id}
            request={r}
            status={handled[r.id]?.status}
            busy={busy}
            onConfirm={() => accept.mutate(r.id, { onSuccess: () => settle(r, 'ok'), onError: (e) => toast.error(errorText(e)) })}
            onDelete={() => decline.mutate(r.id, { onSuccess: () => settle(r, 'no'), onError: (e) => toast.error(errorText(e)) })}
          />
        ))}
      </ul>
    </section>
  );
}

function RequestRow({
  request,
  status,
  busy,
  onConfirm,
  onDelete,
}: {
  request: FriendRequest;
  status: Handled['status'] | undefined;
  busy: boolean;
  onConfirm: () => void;
  onDelete: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const open = useOpenDirectChat();
  const { user } = request;

  const meta = [
    request.mutualCount > 0 ? t('friends.meta.mutual', { count: request.mutualCount }) : request.district ? t('friends.meta.from', { district: districtLabel(t, request.district) }) : '',
    cityLabel(t, user.city),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className="flex gap-3 rounded-[18px] bg-field p-3">
      <Link to={paths.profile(user.id)} className="flex-none" aria-label={user.name}>
        <Avatar user={user} size={60} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <Link to={paths.profile(user.id)} className="min-w-0 truncate text-[15px] font-extrabold">
              {user.name}
            </Link>
            <span className="flex-none text-xs text-muted-2">{relativeTime(request.createdAt, t, i18n.language)}</span>
          </div>
          {meta && <div className="truncate text-[13px] text-muted">{meta}</div>}
        </div>

        {status === undefined && (
          <div className="flex gap-2">
            <Button size="sm" className="flex-1 text-sm font-extrabold" disabled={busy} aria-label={t('friends.confirmLabel', { name: user.name })} onClick={onConfirm}>
              {t('friends.confirm')}
            </Button>
            <Button variant="soft" size="sm" className="flex-1 bg-line text-sm font-extrabold" disabled={busy} aria-label={t('friends.deleteLabel', { name: user.name })} onClick={onDelete}>
              {t('friends.delete')}
            </Button>
          </div>
        )}
        {status === 'ok' && (
          <div role="status" className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-brand">{t('friends.nowFriends')}</span>
            <Button
              variant="soft"
              size="sm"
              className="bg-brand-tint px-4 text-sm font-extrabold text-brand"
              loading={open.isPending}
              aria-label={t('friends.messageLabel', { name: user.name })}
              onClick={() => open.mutate(user.id, { onSuccess: (chat) => navigate(paths.chat(chat.id)), onError: (e) => toast.error(errorText(e)) })}
            >
              {t('friends.message')}
            </Button>
          </div>
        )}
        {status === 'no' && (
          <p role="status" className="m-0 text-[13px] font-bold text-muted-2">
            {t('friends.removed')}
          </p>
        )}
      </div>
    </li>
  );
}

/* ---------- suggestions ---------- */

/** What the screen shows for a suggested person right now (it may be newer than the server list). */
interface Mark {
  state: 'none' | 'requested' | 'friends';
  requestId: string | null;
}

function SuggestionsPanel() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const list = useSuggestions();
  const send = useSendFriendRequest();
  const cancel = useCancelRequest();
  const [local, setLocal] = useState<Record<string, Mark>>({});
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;

  const markOf = (s: Suggestion): Mark => local[s.user.id] ?? { state: s.requested ? 'requested' : 'none', requestId: s.requestId };
  const setMark = (userId: string, mark: Mark | null) =>
    setLocal((all) => {
      const next = { ...all };
      if (mark) next[userId] = mark;
      else delete next[userId];
      return next;
    });
  const lock = (userId: string, on: boolean) =>
    setBusy((set) => {
      const next = new Set(set);
      if (on) next.add(userId);
      else next.delete(userId);
      return next;
    });

  const toggle = (s: Suggestion) => {
    const id = s.user.id;
    const now = markOf(s);
    if (busy.has(id) || now.state === 'friends') return;
    lock(id, true);
    if (now.state === 'requested') {
      if (!now.requestId) {
        lock(id, false);
        return;
      }
      setMark(id, { state: 'none', requestId: null });
      cancel.mutate(now.requestId, {
        onError: (e) => {
          setMark(id, now);
          toast.error(errorText(e));
        },
        onSettled: () => lock(id, false),
      });
      return;
    }
    setMark(id, { state: 'requested', requestId: null });
    send.mutate(id, {
      onSuccess: (res) => setMark(id, { state: res.status === 'friends' ? 'friends' : 'requested', requestId: res.requestId }),
      onError: (e) => {
        setMark(id, { state: 'none', requestId: null });
        toast.error(errorText(e));
      },
      onSettled: () => lock(id, false),
    });
  };

  const district = me?.district ? districtLabel(t, me.district) : '';
  const city = me?.city ? cityLabel(t, me.city) : '';
  const title = district && city ? t('friends.suggestionsFrom', { district, city }) : city ? t('friends.suggestionsCity', { city }) : t('friends.suggestionsAny');
  const items = list.data.items;

  if (items.length === 0) return <EmptyState body={t('friends.noSuggestions')} />;

  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <SectionTitle>{title}</SectionTitle>
      <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0">
        {items.map((s) => {
          const mark = markOf(s);
          const meta = [districtLabel(t, s.district), s.mutualCount > 0 ? t('friends.meta.mutual', { count: s.mutualCount }) : ''].filter(Boolean).join(' · ');
          const requested = mark.state === 'requested';
          return (
            <li key={s.user.id} className="flex flex-col items-center gap-2 rounded-[18px] border border-line px-3 py-3.5 text-center">
              <Link to={paths.profile(s.user.id)} aria-label={s.user.name}>
                <Avatar user={s.user} size={64} />
              </Link>
              <Link to={paths.profile(s.user.id)} className="w-full truncate text-sm font-extrabold">
                {s.user.name}
              </Link>
              <span className="min-h-8 text-xs leading-4 text-muted">{meta}</span>
              {mark.state === 'friends' ? (
                <span className="flex h-10 w-full items-center justify-center rounded-xl bg-brand-tint text-[13px] font-extrabold text-brand">{t('friends.friendsNow')}</span>
              ) : (
                <Button
                  size="sm"
                  full
                  className="font-extrabold"
                  variant={requested ? 'soft' : 'primary'}
                  aria-pressed={requested}
                  aria-label={requested ? t('friends.requestedLabel', { name: s.user.name }) : t('friends.addLabel', { name: s.user.name })}
                  disabled={busy.has(s.user.id)}
                  onClick={() => toggle(s)}
                >
                  {requested ? t('friends.requested') : t('friends.add')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- your friends ---------- */

function FriendsPanel({ onFindPeople }: { onFindPeople: () => void }) {
  const { t } = useTranslation();
  const friends = useFriends();

  if (friends.isPending) return <Loading />;
  if (friends.isError) return <ErrorState error={friends.error} onRetry={() => void friends.refetch()} />;

  const { items, total } = friends.data;
  if (items.length === 0) {
    return (
      <EmptyState
        body={t('friends.noFriends')}
        action={
          <Button variant="outline" size="md" onClick={onFindPeople}>
            {t('friends.tabs.suggestions')}
          </Button>
        }
      />
    );
  }

  return (
    <section aria-label={t('friends.tabs.all')} className="flex flex-col gap-2.5">
      <SectionTitle>{t('common.count.friends', { count: total })}</SectionTitle>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {items.map((f) => (
          <FriendRow key={f.user.id} friend={f} />
        ))}
      </ul>
    </section>
  );
}

function FriendRow({ friend }: { friend: Friend }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const open = useOpenDirectChat();
  const { user } = friend;
  const meta = [cityLabel(t, user.city), lastActiveText(t, friend)].filter(Boolean).join(' · ');

  return (
    <li className="flex items-center gap-3 py-1.5">
      <Link to={paths.profile(user.id)} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar user={user} size={52} online={friend.online} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-bold">{user.name}</span>
          {meta && <span className={cn('truncate text-[13px]', friend.online ? 'font-semibold text-brand' : 'text-muted')}>{meta}</span>}
        </span>
      </Link>
      <IconButton
        label={t('friends.messageLabel', { name: user.name })}
        className="bg-brand-tint text-brand"
        disabled={open.isPending}
        onClick={() => open.mutate(user.id, { onSuccess: (chat) => navigate(paths.chat(chat.id)), onError: (e) => toast.error(errorText(e)) })}
      >
        <Fa name="message-circle" strokeWidth={2.2} className="text-[19px]" />
      </IconButton>
      <IconLink to={paths.call.video(user.id)} label={t('friends.videoLabel', { name: user.name })} tone="tile">
        <Fa name="video" strokeWidth={2.1} className="text-xl" />
      </IconLink>
    </li>
  );
}
