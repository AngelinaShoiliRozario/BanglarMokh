import type { StoryRailItem } from '@banglarmokh/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { Skeleton } from '@/components/ui/States';
import { useStoryRail } from '@/lib/api/hooks/stories';
import { mediaSrc } from '@/lib/api/http';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';
import { STORY_COLOR_CLASS } from './parts';

/**
 * A story card is 100 x 160 px with 12px corners (like Facebook). On a 360 to 390 px phone about three and a half cards show,
 * so people can see there is more to swipe.
 */
const CARD = 'relative block h-40 w-[100px] flex-none overflow-hidden rounded-xl';

/** How many grey placeholder cards show while the row is loading, so the screen does not jump when the cards arrive. */
const PLACEHOLDERS = 3;

/**
 * The row of 24-hour stories on the Home feed, as tall cards.
 * The first card is "Create story". Then your own story (if you have one) and the stories of other people, newest first.
 * A story card shows the picture of the story (or its colour), a small round photo of the person with a green ring while the
 * story is new to you, and the name at the bottom.
 * The server decides which stories are in the list (the audience and the 24-hour end are unchanged), and this row never shows who watched.
 */
export function StoryRail() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const { data, isPending } = useStoryRail();
  if (!me) return null;

  const items = data?.items ?? [];
  const mine = items.find((i) => i.author.id === me.id);
  const others = items.filter((i) => i.author.id !== me.id);

  return (
    <section aria-label={t('feed.storiesLabel')} className="bg-white pb-3 pt-2.5">
      <ul className="no-scrollbar m-0 flex list-none snap-x snap-proximity scroll-pl-3 gap-2 overflow-x-auto p-0 px-3">
        <li className="flex-none snap-start">
          <Link to={paths.newStory} className={cn(CARD, 'flex flex-col border border-line bg-white text-ink')}>
            <span aria-hidden="true" className="flex h-[108px] w-full items-center justify-center bg-brand-tint">
              <Avatar user={me} size={56} />
            </span>
            <span aria-hidden="true" className="absolute left-1/2 top-[92px] flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border-[3px] border-white bg-ptGreen-600 text-white">
              <Fa name="plus" strokeWidth={3.5} className="text-xs" />
            </span>
            <span className="flex flex-1 items-end justify-center px-1.5 pb-2 text-center text-xs font-bold leading-[15px]">{t('feed.createStory')}</span>
          </Link>
        </li>
        {mine && (
          <li className="flex-none snap-start">
            <StoryCard item={mine} label={t('feed.yourStory')} aria={t('feed.yourStory')} to={paths.stories(me.id)} />
          </li>
        )}
        {others.map((item) => (
          <li key={item.author.id} className="flex-none snap-start">
            <StoryCard item={item} label={firstName(item.author.name)} aria={t(item.hasUnseen ? 'feed.storyOfNew' : 'feed.storyOf', { name: item.author.name })} to={paths.stories(item.author.id)} />
          </li>
        ))}
        {isPending &&
          Array.from({ length: PLACEHOLDERS }, (_, i) => (
            <li key={i} aria-hidden="true" className="flex-none snap-start">
              <Skeleton className="h-40 w-[100px] rounded-xl" />
            </li>
          ))}
      </ul>
    </section>
  );
}

/**
 * One story card. The picture is drawn only from our own upload addresses (mediaSrc refuses anything else) and is loaded lazily,
 * so a card far to the right costs no mobile data until the person swipes near it. A story made of colour and words has no picture:
 * it shows its colour and the first words (plain text, never HTML).
 */
function StoryCard({ item, label, aria, to }: { item: StoryRailItem; label: string; aria: string; to: string }) {
  const photo = mediaSrc(item.preview.mediaUrl);
  const color = item.preview.bgColor ? STORY_COLOR_CLASS[item.preview.bgColor] : 'bg-ptGreen-600';
  return (
    <Link to={to} aria-label={aria} className={cn(CARD, 'bg-slate-200 text-white')}>
      {photo ? (
        <img src={photo} alt="" width={100} height={160} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true" className={cn('absolute inset-0 flex items-center justify-center px-2.5 pb-9 pt-12 text-center', color)}>
          <span className="line-clamp-4 break-words text-[13px] font-bold leading-[17px]">{item.preview.caption}</span>
        </span>
      )}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
      <span aria-hidden="true" className={cn('absolute left-2 top-2 flex rounded-full border-2 border-white ring-[3px]', item.hasUnseen ? 'ring-online' : 'ring-transparent')}>
        <Avatar user={item.author} size={36} />
      </span>
      <span aria-hidden="true" className="absolute inset-x-2 bottom-2 truncate text-left text-[13px] font-bold leading-4">
        {label}
      </span>
    </Link>
  );
}
