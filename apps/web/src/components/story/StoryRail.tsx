import type { StoryRailItem } from '@banglarmokh/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { useStoryRail } from '@/lib/api/hooks/stories';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';

/** One story in the row: a 66px column with the round picture on top and the name under it (design). */
const COLUMN = 'flex w-[66px] flex-none flex-col items-center gap-1.5 text-ink';
const NAME = 'w-full truncate text-center text-xs font-semibold';

/**
 * The row of 24-hour stories on top of the feed, as round pictures.
 * The first one adds a story. The green ring means "not watched yet", the grey ring means "watched".
 */
export function StoryRail() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const { data } = useStoryRail();
  if (!me) return null;

  const items = data?.items ?? [];
  const mine = items.find((i) => i.author.id === me.id);
  const others = items.filter((i) => i.author.id !== me.id);

  return (
    <section aria-label={t('feed.storiesLabel')} className="bg-white pb-3 pt-3.5">
      <ul className="no-scrollbar m-0 flex list-none gap-3 overflow-x-auto p-0 px-4">
        <li className="flex-none">
          <Link to={paths.newStory} aria-label={t('feed.addStory')} className={COLUMN}>
            <span className="relative flex h-16 w-16 rounded-full bg-avatar-blank">
              <Avatar user={me} size={64} />
              <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-white bg-ptGreen-600 text-white">
                <Fa name="plus" strokeWidth={3.5} className="text-xs" />
              </span>
            </span>
            <span className={NAME}>{mine ? t('feed.addStoryCard') : t('feed.yourStory')}</span>
          </Link>
        </li>
        {mine && (
          <li className="flex-none">
            <StoryCircle item={mine} label={t('feed.yourStory')} aria={t('feed.yourStory')} to={paths.stories(me.id)} />
          </li>
        )}
        {others.map((item) => (
          <li key={item.author.id} className="flex-none">
            <StoryCircle item={item} label={firstName(item.author.name)} aria={t('feed.storyOf', { name: item.author.name })} to={paths.stories(item.author.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function StoryCircle({ item, label, aria, to }: { item: StoryRailItem; label: string; aria: string; to: string }) {
  return (
    <Link to={to} aria-label={aria} className={COLUMN}>
      <span className={cn('flex h-16 w-16 rounded-full border-[2.5px] p-[3px]', item.hasUnseen ? 'border-ptGreen-600' : 'border-slate-300')}>
        <Avatar user={item.author} size={53} />
      </span>
      <span className={NAME}>{label}</span>
    </Link>
  );
}
