import type { Group, Suggestion } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { toast } from '@/components/ui/Toast';
import { useCounters } from '@/lib/api/hooks/counters';
import { useCancelRequest, useSendFriendRequest, useSuggestions } from '@/lib/api/hooks/friends';
import { useGroups, useToggleGroup } from '@/lib/api/hooks/groups';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';

/** How many cards the strip shows. The full lists are one tap away. */
const SHOWN = 8;

/**
 * "Portugal Groups & Friends": a row of group cards, with a button that switches to a row of people you may know.
 * The full screens (all groups, all friends and requests) are linked underneath.
 */
export function GroupsStrip() {
  const { t } = useTranslation();
  const [people, setPeople] = useState(false);
  const groups = useGroups('all');
  const suggestions = useSuggestions();
  const counters = useCounters();
  const requests = counters.data?.friendRequests ?? 0;
  const groupItems = (groups.data?.items ?? []).slice(0, SHOWN);
  const peopleItems = (suggestions.data?.items ?? []).slice(0, SHOWN);
  const peopleCount = suggestions.data?.items.length ?? 0;

  return (
    <section aria-label={t('feed.groupsHeading')} className="space-y-2.5 border-y border-slate-200 bg-white px-3.5 py-3">
      <div className="flex items-center justify-between">
        <h2 className="m-0 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-800">
          <Fa name="users" className="text-ptGreen-600" /> {t('feed.groupsHeading')}
        </h2>
        <div className="flex items-center gap-3">
          <button type="button" aria-pressed={people} onClick={() => setPeople((v) => !v)} className="text-[11px] font-bold text-ptGreen-600 hover:underline">
            {people ? t('feed.seeGroups') : t('feed.seePeople', { count: peopleCount })}
          </button>
          <Link to="/search" aria-label={t('feed.searchPage.title')} className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs text-slate-700 transition hover:bg-slate-200">
            <Fa name="magnifying-glass" />
          </Link>
        </div>
      </div>

      {!people && <GroupCards items={groupItems} loading={groups.isPending} />}
      {people && <PeopleCards items={peopleItems} loading={suggestions.isPending} />}

      <div className="flex items-center justify-between text-[11px] font-bold text-ptGreen-600">
        <Link to={paths.groups} className="hover:underline">
          {t('feed.allGroups')}
        </Link>
        <Link to={paths.friends} className="relative hover:underline">
          {t('feed.myFriends')}
          {requests > 0 && <span aria-label={t('feed.newRequests')} className="absolute -right-2.5 -top-0.5 h-2 w-2 rounded-full bg-ptRed-500" />}
        </Link>
      </div>
    </section>
  );
}

function GroupCards({ items, loading }: { items: Group[]; loading: boolean }) {
  const { t } = useTranslation();
  const toggle = useToggleGroup();
  if (loading) return <p className="m-0 text-[11px] text-slate-500">{t('common.loading')}</p>;
  if (items.length === 0) return <p className="m-0 text-[11px] text-slate-500">{t('feed.noGroups')}</p>;
  return (
    <ul className="no-scrollbar m-0 flex list-none gap-2.5 overflow-x-auto p-0">
      {items.map((g) => (
        <li key={g.id} className="flex min-w-[165px] shrink-0 flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <div>
            <h3 className="m-0 truncate text-xs font-bold text-slate-900">
              <Link to={paths.group(g.id)}>{g.name}</Link>
            </h3>
            <p className="m-0 text-[10px] text-slate-500">{t('common.count.members', { count: g.memberCount })}</p>
          </div>
          <button
            type="button"
            aria-pressed={g.joined}
            disabled={toggle.isPending}
            onClick={() => toggle.mutate({ id: g.id, joined: g.joined }, { onError: (e) => toast.error(errorText(e)) })}
            className={cn('w-full rounded-lg py-1 text-[11px] font-bold transition', g.joined ? 'bg-emerald-100 text-ptGreen-700' : 'bg-ptGreen-600 text-white')}
          >
            {g.joined ? `✓ ${t('feed.joined')}` : `+ ${t('feed.joinGroup')}`}
          </button>
        </li>
      ))}
    </ul>
  );
}

function PeopleCards({ items, loading }: { items: Suggestion[]; loading: boolean }) {
  const { t } = useTranslation();
  const send = useSendFriendRequest();
  const cancel = useCancelRequest();
  if (loading) return <p className="m-0 text-[11px] text-slate-500">{t('common.loading')}</p>;
  if (items.length === 0) return <p className="m-0 text-[11px] text-slate-500">{t('feed.noPeople')}</p>;
  return (
    <ul className="no-scrollbar m-0 flex list-none gap-2.5 overflow-x-auto p-0">
      {items.map((s) => (
        <li key={s.user.id} className="flex min-w-[155px] shrink-0 flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
          <Link to={paths.profile(s.user.id)} aria-label={t('post.openProfile', { name: s.user.name })}>
            <Avatar user={s.user} size={40} className="rounded-full border border-slate-200" />
          </Link>
          <div className="w-full min-w-0">
            <h3 className="m-0 truncate text-xs font-bold text-slate-900">{s.user.name}</h3>
            <p className="m-0 truncate text-[10px] text-slate-500">{cityLabel(t, s.user.city) || t('feed.noCity')}</p>
          </div>
          <button
            type="button"
            aria-pressed={s.requested}
            disabled={send.isPending || cancel.isPending}
            onClick={() => {
              const fail = (e: unknown) => toast.error(errorText(e));
              if (s.requested && s.requestId) cancel.mutate(s.requestId, { onError: fail });
              else if (!s.requested) send.mutate(s.user.id, { onError: fail });
            }}
            className={cn('w-full rounded-lg py-1 text-[11px] font-bold transition', s.requested ? 'bg-slate-200 text-slate-700' : 'bg-ptGreen-600 text-white')}
          >
            {s.requested ? `✓ ${t('feed.requestSent')}` : `+ ${t('feed.addFriend')}`}
          </button>
        </li>
      ))}
    </ul>
  );
}
