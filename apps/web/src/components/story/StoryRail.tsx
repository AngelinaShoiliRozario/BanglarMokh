import type { StoryRailItem } from '@banglarmokh/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { mediaSrc } from '@/lib/api/http';
import { useStoryRail } from '@/lib/api/hooks/stories';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { firstName, initials, toneClass } from '@/lib/people';
import { useSession } from '@/lib/session';
import { STORY_COLOR_CLASS } from './parts';

/**
 * Same size for every card in the row (design: 82 x 128).
 * The width is fixed (not min-width): a story with only text must not stretch the card to fit its caption on one line.
 */
const CARD = 'relative h-[128px] w-[82px] shrink-0 overflow-hidden rounded-2xl';

/** The row of 24-hour stories on top of the feed: "Add Story" first, then one tall card per person. */
export function StoryRail() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const { data } = useStoryRail();
  if (!me) return null;

  const items = data?.items ?? [];
  const mine = items.find((i) => i.author.id === me.id);
  const others = items.filter((i) => i.author.id !== me.id);
  const cover = mediaSrc(me.avatarUrl);

  return (
    <section aria-label={t('feed.storiesLabel')} className="border-b border-slate-200 bg-white px-3 py-3">
      <ul className="no-scrollbar m-0 flex list-none gap-2.5 overflow-x-auto p-0">
        <li className="flex-none">
          <Link to={paths.newStory} aria-label={t('feed.addStory')} className={cn(CARD, 'group flex flex-col border border-slate-200 bg-slate-50')}>
            {cover ? (
              <img src={cover} alt="" loading="lazy" decoding="async" className="h-24 w-full object-cover transition group-hover:scale-105" />
            ) : (
              <span aria-hidden="true" className={cn('flex h-24 w-full items-center justify-center text-2xl font-extrabold', toneClass(me.id))}>
                {initials(me.name)}
              </span>
            )}
            <span aria-hidden="true" className="absolute left-1/2 top-[80px] flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border-2 border-white bg-ptGreen-600 text-white shadow-sm">
              <Fa name="plus" className="text-xs" />
            </span>
            <span className="mt-3.5 px-1 text-center text-[10px] font-bold leading-tight text-slate-800">{t('feed.addStoryCard')}</span>
          </Link>
        </li>
        {mine && (
          <li className="flex-none">
            <StoryCard item={mine} label={t('feed.yourStory')} aria={t('feed.yourStory')} to={paths.stories(me.id)} />
          </li>
        )}
        {others.map((item) => (
          <li key={item.author.id} className="flex-none">
            <StoryCard item={item} label={firstName(item.author.name)} aria={t('feed.storyOf', { name: item.author.name })} to={paths.stories(item.author.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function StoryCard({ item, label, aria, to }: { item: StoryRailItem; label: string; aria: string; to: string }) {
  const image = mediaSrc(item.preview.mediaUrl);
  const color = item.preview.bgColor;
  return (
    <Link to={to} aria-label={aria} className={cn(CARD, 'group block')}>
      {image ? (
        <img src={image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition group-hover:scale-105" />
      ) : (
        <span aria-hidden="true" className={cn('flex h-full w-full items-center justify-center px-2 pt-8 text-center text-[11px] font-bold leading-tight text-white', color ? STORY_COLOR_CLASS[color] : 'bg-slate-700')}>
          <span className="line-clamp-4 break-words">{item.preview.caption}</span>
        </span>
      )}
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
      <span className={cn('absolute left-2 top-2 h-8 w-8 rounded-full', item.hasUnseen ? 'story-ring' : 'story-ring-seen')}>
        <Avatar user={item.author} size={27} className="rounded-full border border-white" />
      </span>
      <span className="absolute bottom-2 left-2 right-1 truncate text-[10px] font-bold leading-tight text-white">{label}</span>
    </Link>
  );
}
