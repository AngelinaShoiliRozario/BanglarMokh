import type { Group, Suggestion } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { type AvatarUser } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toast';
import { mediaSrc } from '@/lib/api/http';
import { useCounters } from '@/lib/api/hooks/counters';
import { useCancelRequest, useSendFriendRequest, useSuggestions } from '@/lib/api/hooks/friends';
import { useGroups, useToggleGroup } from '@/lib/api/hooks/groups';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { groupName, groupTone } from '@/lib/groups';
import { initials, toneClass, toneClassByNumber } from '@/lib/people';
import { paths } from '@/lib/paths';

/** How many cards the strip shows. The full lists are one tap away. */
const SHOWN = 8;

/** A card of the strip, like Facebook's "Groups you may like" and "People you may know": a picture on top, then the name and one button. */
const CARD = 'flex w-[158px] flex-none snap-start flex-col overflow-hidden rounded-lg border border-line-2 bg-white';
const NOTE = 'm-0 px-3 pb-2 text-[14px] text-muted-2';
/** The grey "See all" buttons under the cards. */
const FOOT = 'relative flex min-h-9 flex-1 items-center justify-center rounded-md bg-slate-200 px-2 py-1.5 text-center text-[14px] font-semibold leading-[18px] text-ink transition-colors hover:bg-slate-300';
const LIST = 'no-scrollbar m-0 flex list-none snap-x snap-mandatory scroll-px-3 gap-2 overflow-x-auto px-3 pb-1 pt-1';

/**
 * "Groups & Friends": a white box with a row of group cards, and a button that switches to a row of people you may know.
 * The full screens (all groups, My friends with its requests) are linked underneath, as two grey buttons.
 * Both button names are kept short so each fits on one line on a 320 px phone. A red dot on "My friends" says a request is waiting.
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
    <section aria-label={t('feed.groupsHeading')} className="bg-white">
      <div className="flex items-center justify-between gap-3 pb-1 pl-3 pr-1.5 pt-3">
        <h2 className="m-0 min-w-0 text-[17px] font-bold leading-6 text-ink">{t('feed.groupsHeading')}</h2>
        <button type="button" onClick={() => setPeople((v) => !v)} className="flex h-9 flex-none items-center whitespace-nowrap rounded-md px-2 text-[15px] font-semibold text-ptGreen-600 transition-colors hover:bg-slate-100">
          {people ? t('feed.seeGroups') : t('feed.seePeople', { count: peopleCount })}
        </button>
      </div>

      {!people && <GroupCards items={groupItems} loading={groups.isPending} />}
      {people && <PeopleCards items={peopleItems} loading={suggestions.isPending} />}

      <div className="flex gap-2 px-3 pb-3 pt-2">
        <Link to={paths.groups} className={FOOT}>
          {t('feed.allGroups')}
        </Link>
        <Link to={paths.friends} className={FOOT}>
          {t('feed.myFriends')}
          {requests > 0 && (
            <>
              <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-ptRed-500" />
              <span className="sr-only-label"> ({t('feed.newRequests')})</span>
            </>
          )}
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
    <ul className={LIST}>
      {items.map((g) => (
        <li key={g.id} className={CARD}>
          {/* The picture is a second way to open the group; the name below is the link that screen readers use. */}
          <Link to={paths.group(g.id)} tabIndex={-1} aria-hidden="true" className={cn('flex h-[96px] items-center justify-center text-[32px] font-bold', toneClassByNumber(groupTone(g)))}>
            {g.mark}
          </Link>
          <div className="flex flex-1 flex-col gap-2 p-2.5">
            <div className="min-h-[46px]">
              <h3 className="m-0 line-clamp-2 break-words text-[15px] font-semibold leading-5 text-ink">
                <Link to={paths.group(g.id)}>{groupName(t, g)}</Link>
              </h3>
              <p className="m-0 truncate text-[13px] leading-[18px] text-muted-2">{t('common.count.members', { count: g.memberCount })}</p>
            </div>
            <Button
              variant={g.joined ? 'grey' : 'tint'}
              size="fb"
              full
              className="mt-auto"
              aria-pressed={g.joined}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate({ id: g.id, joined: g.joined }, { onError: (e) => toast.error(errorText(e)) })}
            >
              {g.joined ? t('feed.joined') : t('feed.joinGroup')}
            </Button>
          </div>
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
    <ul className={LIST}>
      {items.map((s) => (
        <li key={s.user.id} className={CARD}>
          <Link to={paths.profile(s.user.id)} tabIndex={-1} aria-hidden="true" className="block aspect-[4/3] w-full">
            <PersonPicture user={s.user} />
          </Link>
          <div className="flex flex-1 flex-col gap-2 p-2.5">
            <div className="min-h-[46px] min-w-0">
              <h3 className="m-0 truncate text-[15px] font-semibold leading-5 text-ink">
                <Link to={paths.profile(s.user.id)}>{s.user.name}</Link>
              </h3>
              <p className="m-0 truncate text-[13px] leading-[18px] text-muted-2">{cityLabel(t, s.user.city) || t('feed.noCity')}</p>
            </div>
            <Button
              variant={s.requested ? 'grey' : 'tint'}
              size="fb"
              full
              className="mt-auto"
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
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The person's photo filling the top of a card, or their initials on their own colour when they have no photo. */
function PersonPicture({ user }: { user: AvatarUser }) {
  const src = mediaSrc(user.avatarUrl);
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full bg-avatar-blank object-cover" />;
  return <span className={cn('flex h-full w-full items-center justify-center text-[40px] font-bold', toneClass(user.id))}>{initials(user.name)}</span>;
}
