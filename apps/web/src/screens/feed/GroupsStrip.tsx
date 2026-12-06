import type { Group, Suggestion } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar, MarkAvatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { toast } from '@/components/ui/Toast';
import { useCounters } from '@/lib/api/hooks/counters';
import { useCancelRequest, useSendFriendRequest, useSuggestions } from '@/lib/api/hooks/friends';
import { useGroups, useToggleGroup } from '@/lib/api/hooks/groups';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { groupName, groupTone } from '@/lib/groups';
import { paths } from '@/lib/paths';

/** How many cards the strip shows. The full lists are one tap away. */
const SHOWN = 8;

const CARD = 'flex flex-none flex-col justify-between gap-3 rounded-[18px] border border-line p-3';
const NOTE = 'm-0 px-3.5 text-[13px] text-muted';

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
    <section aria-label={t('feed.groupsHeading')} className="mx-3 flex flex-col gap-1.5 rounded-[20px] bg-white py-2">
      <div className="flex items-center justify-between gap-2 pl-3.5 pr-1.5">
        <h2 className="m-0 flex min-w-0 items-center gap-2 text-base font-extrabold text-ink">
          <Fa name="users" className="flex-none text-xl text-ptGreen-600" />
          <span className="leading-5">{t('feed.groupsHeading')}</span>
        </h2>
        <button
          type="button"
          aria-pressed={people}
          onClick={() => setPeople((v) => !v)}
          className="h-11 flex-none whitespace-nowrap rounded-xl px-2.5 text-[13px] font-extrabold text-ptGreen-600 hover:bg-ptGreen-50"
        >
          {people ? t('feed.seeGroups') : t('feed.seePeople', { count: peopleCount })}
        </button>
      </div>

      {!people && <GroupCards items={groupItems} loading={groups.isPending} />}
      {people && <PeopleCards items={peopleItems} loading={suggestions.isPending} />}

      <div className="flex items-center justify-between px-1.5 text-[13px] font-extrabold text-ptGreen-600">
        <Link to={paths.groups} className="flex h-11 items-center rounded-xl px-2 hover:bg-ptGreen-50">
          {t('feed.allGroups')}
        </Link>
        <Link to={paths.friends} className="relative flex h-11 items-center rounded-xl px-2 hover:bg-ptGreen-50">
          {t('feed.myFriends')}
          {requests > 0 && <span aria-label={t('feed.newRequests')} className="absolute right-0 top-2 h-2.5 w-2.5 rounded-full bg-ptRed-500" />}
        </Link>
      </div>
    </section>
  );
}

function GroupCards({ items, loading }: { items: Group[]; loading: boolean }) {
  const { t } = useTranslation();
  const toggle = useToggleGroup();
  if (loading) return <p className={NOTE}>{t('common.loading')}</p>;
  if (items.length === 0) return <p className={NOTE}>{t('feed.noGroups')}</p>;
  return (
    <ul className="no-scrollbar m-0 flex list-none gap-2.5 overflow-x-auto px-3.5 py-1">
      {items.map((g) => (
        <li key={g.id} className={`${CARD} w-[176px]`}>
          <div className="flex items-center gap-2.5">
            <MarkAvatar mark={g.mark} tone={groupTone(g)} size={44} />
            <div className="min-w-0">
              <h3 className="m-0 line-clamp-2 break-words text-[15px] font-extrabold leading-5 text-ink">
                <Link to={paths.group(g.id)}>{groupName(t, g)}</Link>
              </h3>
              <p className="m-0 truncate text-xs text-muted">{t('common.count.members', { count: g.memberCount })}</p>
            </div>
          </div>
          <Button
            variant={g.joined ? 'outline' : 'primary'}
            size="chip"
            full
            aria-pressed={g.joined}
            disabled={toggle.isPending}
            onClick={() => toggle.mutate({ id: g.id, joined: g.joined }, { onError: (e) => toast.error(errorText(e)) })}
          >
            {g.joined ? t('feed.joined') : t('feed.joinGroup')}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function PeopleCards({ items, loading }: { items: Suggestion[]; loading: boolean }) {
  const { t } = useTranslation();
  const send = useSendFriendRequest();
  const cancel = useCancelRequest();
  if (loading) return <p className={NOTE}>{t('common.loading')}</p>;
  if (items.length === 0) return <p className={NOTE}>{t('feed.noPeople')}</p>;
  return (
    <ul className="no-scrollbar m-0 flex list-none gap-2.5 overflow-x-auto px-3.5 py-1">
      {items.map((s) => (
        <li key={s.user.id} className={`${CARD} w-[156px] items-center text-center`}>
          <div className="flex w-full flex-col items-center gap-2">
            <Link to={paths.profile(s.user.id)} aria-label={t('post.openProfile', { name: s.user.name })}>
              <Avatar user={s.user} size={52} />
            </Link>
            <div className="w-full min-w-0">
              <h3 className="m-0 truncate text-sm font-extrabold text-ink">{s.user.name}</h3>
              <p className="m-0 truncate text-xs text-muted">{cityLabel(t, s.user.city) || t('feed.noCity')}</p>
            </div>
          </div>
          <Button
            variant={s.requested ? 'soft' : 'primary'}
            size="chip"
            full
            aria-pressed={s.requested}
            disabled={send.isPending || cancel.isPending}
            onClick={() => {
              const fail = (e: unknown) => toast.error(errorText(e));
              if (s.requested && s.requestId) cancel.mutate(s.requestId, { onError: fail });
              else if (!s.requested) send.mutate(s.user.id, { onError: fail });
            }}
          >
            {s.requested ? t('feed.requestSent') : t('feed.addFriend')}
          </Button>
        </li>
      ))}
    </ul>
  );
}
